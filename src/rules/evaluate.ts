import { screenPayment } from '../screening'
import { SepaReasonCode, StablecoinReasonCode } from '../rails/reason-codes'
import { CaseRoute, Confidence, FixAction, PaymentStatus, ProposalSource } from '../types'
import { DUPLICATE_WINDOW_DAYS, MS_PER_DAY, RouteReason } from './constants'
import type { ReasonCode } from '../rails/reason-codes'
import type { EvidenceBundle, Payment } from '../types'
import type { RulesOutcome } from './types'

/** Why each reason code is returned to the sender when its rule applies. */
const RETURN_REASONING = {
  [SepaReasonCode.ClosedAccount]: 'The creditor account is closed (AC04), so the money goes back to the sender.',
  [SepaReasonCode.InsufficientFunds]:
    'The rail rejected the payment for liquidity (AM04), so the money goes back and the customer can pay again.',
  [SepaReasonCode.TimeoutAtCreditorAgent]:
    'The creditor agent missed the SEPA Instant deadline (AB05), so the money goes back to the sender.',
  [SepaReasonCode.DuplicatePayment]:
    'An identical payment settled within the duplicate window (DUPL), so this one goes back to the sender.',
  [StablecoinReasonCode.Unconfirmed]:
    'The transaction was dropped before finality (SC_UNCONFIRMED) and no money moved on chain, so it goes back to the sender.',
} as const

/**
 * Decides a case with the rules table of docs/domain.md. Pure and deterministic.
 * A case that screening matches, or that is on the compliance route, never gets a rule proposal.
 */
export function evaluateRules(evidence: EvidenceBundle): RulesOutcome {
  if (evidence.route === CaseRoute.Compliance) {
    return { type: 'routeToCompliance', reason: RouteReason.AlreadyCompliance }
  }
  const screening = screenPayment({ debtor: evidence.payment.debtor, creditor: evidence.payment.creditor })
  if (screening.type === 'screeningMatch') {
    return { type: 'routeToCompliance', reason: RouteReason.ScreeningMatch }
  }
  const failure = latestFailureEvent(evidence)
  if (failure?.reasonCode === undefined) {
    return { type: 'routeToAgent', reason: RouteReason.NoReasonCode }
  }
  return evaluateReasonCode(failure.reasonCode, failure.id, evidence)
}

/** The route of a case: `compliance` when screening or the reason code says so, `rules` when a rule decides, else `agent`. */
export function decideRoute(evidence: EvidenceBundle): CaseRoute {
  const outcome = evaluateRules(evidence)
  switch (outcome.type) {
    case 'ruleProposal':
      return CaseRoute.Rules
    case 'routeToAgent':
      return CaseRoute.Agent
    case 'routeToCompliance':
      return CaseRoute.Compliance
    default:
      return assertNever(outcome)
  }
}

function evaluateReasonCode(code: ReasonCode, eventId: string, evidence: EvidenceBundle): RulesOutcome {
  switch (code) {
    case SepaReasonCode.ClosedAccount:
    case SepaReasonCode.InsufficientFunds:
    case SepaReasonCode.TimeoutAtCreditorAgent:
    case StablecoinReasonCode.Unconfirmed:
      return returnToSender(code, [`event:${eventId}`])
    case SepaReasonCode.DuplicatePayment: {
      const original = findSettledDuplicate(evidence)
      if (original === undefined) return { type: 'routeToAgent', reason: RouteReason.DuplicateNotConfirmed }
      return returnToSender(code, [`event:${eventId}`, `payment:${original.id}`])
    }
    case SepaReasonCode.IncorrectAccountNumber:
    case SepaReasonCode.NameMismatch:
    case SepaReasonCode.ReasonNotSpecified:
    case SepaReasonCode.NarrativeReason:
    case StablecoinReasonCode.WrongNetwork:
      return { type: 'routeToAgent', reason: RouteReason.NoRuleForReasonCode }
    case SepaReasonCode.RegulatoryReason:
    case StablecoinReasonCode.AddressFlagged:
      return { type: 'routeToCompliance', reason: RouteReason.ComplianceReasonCode }
    default:
      return assertNever(code)
  }
}

type ReturnReasonCode = keyof typeof RETURN_REASONING

function returnToSender(code: ReturnReasonCode, evidenceRefs: string[]): RulesOutcome {
  return {
    type: 'ruleProposal',
    source: ProposalSource.Rules,
    proposal: {
      action: FixAction.ReturnToSender,
      params: {},
      confidence: Confidence.High,
      reasoning: RETURN_REASONING[code],
      evidenceRefs,
    },
  }
}

function latestFailureEvent(evidence: EvidenceBundle): EvidenceBundle['events'][number] | undefined {
  return evidence.events
    .filter((event) => event.reasonCode !== undefined)
    .reduce<EvidenceBundle['events'][number] | undefined>(
      (latest, event) =>
        latest === undefined || Date.parse(event.occurredAt) >= Date.parse(latest.occurredAt) ? event : latest,
      undefined,
    )
}

/** An earlier payment with the same parties, amount, currency and remittance text that settled inside the window. */
function findSettledDuplicate(evidence: EvidenceBundle): Payment | undefined {
  const { payment } = evidence
  const windowMs = DUPLICATE_WINDOW_DAYS * MS_PER_DAY
  return evidence.priorPayments.find(
    (prior) =>
      prior.id !== payment.id &&
      prior.status === PaymentStatus.Settled &&
      Math.abs(Date.parse(payment.createdAt) - Date.parse(prior.createdAt)) <= windowMs &&
      sameDetails(payment, prior),
  )
}

function sameDetails(a: Payment, b: Payment): boolean {
  return (
    a.amount === b.amount &&
    a.currency === b.currency &&
    a.remittanceText === b.remittanceText &&
    a.debtor.name === b.debtor.name &&
    a.debtor.account === b.debtor.account &&
    a.creditor.name === b.creditor.name &&
    a.creditor.account === b.creditor.account
  )
}

function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${String(value)}`)
}
