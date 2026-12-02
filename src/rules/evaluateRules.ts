import { assertNever } from '../../contract/errors/appErrors'
import { FAILURE_EVENT_TYPES } from '../payments/paymentLifecycle'
import { screenPayment } from '../screening/screenPayment'
import { SepaReasonCode, StablecoinReasonCode } from '../../contract/rails/reasonCodes'
import { CaseRoute, FixAction } from '../../contract/cases/caseEnums'
import { Confidence, ProposalSource } from '../../contract/gateway/proposal'
import { PaymentStatus } from '../../contract/payments/payment'
import { ScreeningResultType } from '../screening/screenPayment'

import type { ReasonCode } from '../../contract/rails/reasonCodes'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { Payment, PaymentEvent } from '../../contract/payments/payment'
import type { Proposal } from '../../contract/gateway/proposal'

/** Why the rules engine handed a case on. Shown in the case history. */
export const RouteReason = {
  NoReasonCode: 'The payment has no failure reason code',
  ScreeningMatch: 'Sanctions screening matched a party of the payment',
  ComplianceReasonCode: 'The reason code needs a compliance decision',
  AlreadyCompliance: 'The case is already on the compliance route',
  NoRuleForReasonCode: 'No rule covers this reason code',
  DuplicateNotConfirmed: 'No settled payment with the same details within the duplicate window',
} as const
export type RouteReason = (typeof RouteReason)[keyof typeof RouteReason]

/** Tags of `RulesOutcome`. */
export const RulesOutcomeType = {
  RuleProposal: 'ruleProposal',
  RouteToAgent: 'routeToAgent',
  RouteToCompliance: 'routeToCompliance',
} as const

/** A rule produced a fix. The proposal still needs approval before the gateway acts. */
export interface RuleProposal {
  readonly type: typeof RulesOutcomeType.RuleProposal
  readonly source: typeof ProposalSource.Rules
  readonly proposal: Proposal
}

/** No rule decides this case: the agent handles it. */
export interface RouteToAgent {
  readonly type: typeof RulesOutcomeType.RouteToAgent
  readonly reason: RouteReason
}

/** The case needs a compliance decision. Rules never propose for it. */
export interface RouteToCompliance {
  readonly type: typeof RulesOutcomeType.RouteToCompliance
  readonly reason: RouteReason
}

/** Outcome of the rules engine for one case. */
export type RulesOutcome = RuleProposal | RouteToAgent | RouteToCompliance

/** A retry by the customer usually comes the same day or the next, so two days covers it without hiding real repeat payments. */
export const DUPLICATE_WINDOW_DAYS = 2

export const MS_PER_DAY = 86_400_000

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

function compareNewestFirst(a: PaymentEvent, b: PaymentEvent): number {
  return Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id)
}

/**
 * The failure reason: `failureReasonCode` when the bundle has it, else the code of the latest failure event.
 * Events are ordered newest first, ties by id, so the result does not depend on the order of the array.
 */
function findFailure(evidence: EvidenceBundle): Failure | undefined {
  const failures = evidence.events
    .filter((event) => FAILURE_EVENT_TYPES.includes(event.type) && event.reasonCode !== undefined)
    .sort(compareNewestFirst)

  const code = evidence.failureReasonCode ?? failures[0]?.reasonCode
  if (code === undefined) return undefined

  const event = failures.find((candidate) => candidate.reasonCode === code)

  return { code, refs: [event === undefined ? `payment:${evidence.payment.id}` : `event:${event.id}`] }
}

function returnToSender(code: ReturnReasonCode, evidenceRefs: readonly string[]): RulesOutcome {
  return {
    type: RulesOutcomeType.RuleProposal,
    source: ProposalSource.Rules,
    proposal: {
      action: FixAction.ReturnToSender,
      params: {},
      confidence: Confidence.High,
      reasoning: RETURN_REASONING[code],
      evidenceRefs: [...evidenceRefs],
    },
  }
}

function isWithinWindow(payment: Payment, prior: Payment, windowMs: number): boolean {
  const elapsedMs = Date.parse(payment.createdAt) - Date.parse(prior.settledAt ?? prior.createdAt)
  return elapsedMs >= 0 && elapsedMs <= windowMs
}

/** Network and rail are not compared: DUPL is a SEPA code, so duplicates are SEPA payments. */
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

/**
 * An earlier payment with the same parties, amount, currency and remittance text that settled inside the window,
 * measured from its `settledAt` (its `createdAt` when absent) to the creation of this payment.
 */
function findSettledDuplicate(evidence: EvidenceBundle): Payment | undefined {
  const { payment } = evidence
  const windowMs = DUPLICATE_WINDOW_DAYS * MS_PER_DAY

  return evidence.priorPayments.find(
    (prior) =>
      prior.id !== payment.id &&
      prior.status === PaymentStatus.Settled &&
      isWithinWindow(payment, prior, windowMs) &&
      sameDetails(payment, prior),
  )
}

function evaluateReasonCode(code: ReasonCode, refs: readonly string[], evidence: EvidenceBundle): RulesOutcome {
  switch (code) {
    case SepaReasonCode.ClosedAccount:
    case SepaReasonCode.InsufficientFunds:
    case SepaReasonCode.TimeoutAtCreditorAgent:
    case StablecoinReasonCode.Unconfirmed:
      return returnToSender(code, refs)
    case SepaReasonCode.DuplicatePayment: {
      const original = findSettledDuplicate(evidence)
      if (original === undefined)
        return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.DuplicateNotConfirmed }

      return returnToSender(code, [...refs, `payment:${original.id}`])
    }
    case SepaReasonCode.IncorrectAccountNumber:
    case SepaReasonCode.NameMismatch:
    case SepaReasonCode.ReasonNotSpecified:
    case SepaReasonCode.NarrativeReason:
    case StablecoinReasonCode.WrongNetwork:
      return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.NoRuleForReasonCode }
    case SepaReasonCode.RegulatoryReason:
    case StablecoinReasonCode.AddressFlagged:
      return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.ComplianceReasonCode }
    default:
      return assertNever(code)
  }
}

/**
 * Decides a case with the rules table of docs/domain.md. Pure and deterministic.
 * A case that screening matches, or that is on the compliance route, never gets a rule proposal.
 */
export function evaluateRules(evidence: EvidenceBundle): RulesOutcome {
  if (evidence.route === CaseRoute.Compliance) {
    return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.AlreadyCompliance }
  }

  const screening = screenPayment({ debtor: evidence.payment.debtor, creditor: evidence.payment.creditor })

  if (screening.type === ScreeningResultType.ScreeningMatch) {
    return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.ScreeningMatch }
  }

  const failure = findFailure(evidence)

  if (failure === undefined) {
    return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.NoReasonCode }
  }

  return evaluateReasonCode(failure.code, failure.refs, evidence)
}

/** The route of a case: `compliance` when screening or the reason code says so, `rules` when a rule decides, else `agent`. */
export function decideRoute(evidence: EvidenceBundle): CaseRoute {
  const outcome = evaluateRules(evidence)
  switch (outcome.type) {
    case RulesOutcomeType.RuleProposal:
      return CaseRoute.Rules
    case RulesOutcomeType.RouteToAgent:
      return CaseRoute.Agent
    case RulesOutcomeType.RouteToCompliance:
      return CaseRoute.Compliance
    default:
      return assertNever(outcome)
  }
}

type ReturnReasonCode = keyof typeof RETURN_REASONING

interface Failure {
  readonly code: ReasonCode
  /** Evidence references: the failing event when it is found, else the payment. */
  readonly refs: readonly string[]
}
