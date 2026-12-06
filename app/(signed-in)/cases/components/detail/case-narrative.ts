import { CaseRoute, CaseStatus, FixAction } from '../../../../../contract/cases/case-enums'
import { ApprovalDecision, ProposalStatus } from '../../../../../contract/gateway/proposal'
import { assertNever } from '../../../../../contract/errors/assert-never'
import { formatMoney } from '../../../../../contract/money/money'
import { PaymentEventType } from '../../../../../contract/payments/payment'
import { auditActorText, reasonCodeText } from '../../../../components/labels/case-labels'
import { formatAge, formatTimestamp } from '../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../components/labels/ledger-labels'

import { EscalationKind } from '../../../../../contract/api/case-detail-api'
import type { CaseDetail } from '../../../../../contract/api/case-detail-api'
import type { CaseSummary } from '../../../../../contract/api/case-list-api'
import type { EvidenceBundle } from '../../../../../contract/cases/evidence-bundle'
import { MatchBasis, PartyRole, type ScreeningMatchView } from '../../../../../contract/cases/screening-match'

/*
 * The words of the case page around the decision: the sentence under the heading, the heading over the reasoning,
 * the timeline, and why a case without a fix to approve is with a person. Pure functions of the case.
 */

/** One line of the case's timeline. `key` is unique within the timeline. */
export interface TimelineEntry {
  readonly key: string
  readonly at: string
  readonly text: string
}

/** The payment events that mean the payment failed, in the words of the sentence under the heading. */
const FAILURE_VERB: Partial<Record<PaymentEventType, string>> = {
  [PaymentEventType.Failed]: 'failed',
  [PaymentEventType.Rejected]: 'was refused',
  [PaymentEventType.Returned]: 'was returned',
}

/** The heading over the proposal's reasoning, by fix. */
const WHY_HEADING: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'Why the money should go back',
  [FixAction.ResendCorrected]: 'Why send it again',
  [FixAction.RequestInfo]: 'Why ask the customer',
  [FixAction.Escalate]: 'Why a person should decide',
}

/** What `withAPersonText` reads from the case. */
type WithAPersonCase = Pick<CaseDetail, 'summary' | 'evidence' | 'proposal' | 'screeningMatch' | 'escalation'>

/**
 * The sentence under the case heading: what happened to the payment, how long ago and when, and why.
 * @param summary - the case summary
 * @param evidence - the case evidence, for the failure event
 * @param now - the current time, passed in so the sentence stays pure
 * @returns for example `SEPA payment of 18,500.00 EUR failed 20h ago (2026-12-01 20:14 UTC). Account closed (AC04).`
 */
export function caseLede(summary: CaseSummary, evidence: EvidenceBundle, now: Date): string {
  const failure = evidence.events.findLast((event) => FAILURE_VERB[event.type] !== undefined)
  const money = formatMoney({ amount: summary.amount, currency: summary.currency })
  const what = failure
    ? `${RAIL_LABEL[summary.rail]} payment of ${money} ${FAILURE_VERB[failure.type] ?? 'failed'} ${formatAge(failure.occurredAt, now)} ago (${formatTimestamp(failure.occurredAt)}).`
    : `${RAIL_LABEL[summary.rail]} payment of ${money}.`
  const code = evidence.failureReasonCode ?? summary.reasonCode

  return code ? `${what} ${reasonCodeText(code)}.` : what
}

/**
 * The heading over the proposal's reasoning.
 * @param action - the proposed fix
 * @returns for example `Why the money should go back`
 */
export function whyHeading(action: FixAction): string {
  return WHY_HEADING[action]
}

function eventText(type: PaymentEventType, rail: string): string {
  switch (type) {
    case PaymentEventType.Created:
      return 'Payment created'
    case PaymentEventType.Submitted:
      return `Sent to ${rail}`
    case PaymentEventType.Accepted:
      return `Accepted by ${rail}`
    case PaymentEventType.Settled:
      return 'Settled'
    case PaymentEventType.Rejected:
      return 'Refused before sending'
    case PaymentEventType.Failed:
      return 'Refused by the receiving side'
    case PaymentEventType.Returned:
      return "Returned by the beneficiary's bank"
    case PaymentEventType.Resolved:
      return 'Resolved'
    default:
      return assertNever(type)
  }
}

/**
 * The payment's events and then the case's history, as one timeline in the order they were recorded.
 * @param evidence - the case evidence
 * @returns one entry per event and history line
 */
export function caseTimeline(evidence: EvidenceBundle): readonly TimelineEntry[] {
  const rail = RAIL_LABEL[evidence.payment.rail]
  const events = evidence.events.map((event) => ({
    key: `event-${event.id}`,
    at: event.occurredAt,
    text: event.reasonCode
      ? `${eventText(event.type, rail)}: ${reasonCodeText(event.reasonCode)}`
      : eventText(event.type, rail),
  }))
  // History entries have no id; they are append-only, so their position identifies them.
  const history = evidence.caseHistory.map((entry, index) => ({
    key: `history-${index}`,
    at: entry.at,
    text: entry.description,
  }))

  // In the order recorded, not re-sorted by time: events of one moment share a timestamp, and the rail's order is the
  // true one. The case's history comes after the payment's events, as the case opens after the failure.
  return [...events, ...history]
}

/** The fix a closed case carried out, in the past tense, and who approved it. */
function closedText({ evidence, proposal }: WithAPersonCase): string {
  if (proposal?.status !== ProposalStatus.Approved)
    return 'This case is closed. The ledger transactions below show what was posted.'
  const { payment } = evidence
  const money = formatMoney({ amount: payment.amount, currency: payment.currency })
  const fix = proposal.proposal
  const done =
    fix.action === FixAction.ReturnToSender
      ? `Returned ${money} to ${payment.debtor.name}.`
      : fix.action === FixAction.ResendCorrected
        ? `Resent ${money} to ${fix.params.creditorName ?? payment.creditor.name}.`
        : 'Closed.'
  const approvers = proposal.approvals
    .filter((approval) => approval.decision === ApprovalDecision.Approve)
    .map((approval) => approval.reviewer)

  return approvers.length > 0 ? `${done} Approved by ${approvers.join(' and ')}.` : done
}

/** Text that already ends a sentence. */
const SENTENCE_END = /[.!?]$/

/** Text from the server as a sentence: a capital first letter and a full stop. */
function sentence(text: string): string {
  const trimmed = text.trim()
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)

  return SENTENCE_END.test(capitalized) ? capitalized : `${capitalized}.`
}

/**
 * What a case that has no fix waiting for approval is about, and what happens next: what was done on a closed case,
 * why a case is with a person (the compliance form's hint says the money stays held, so this doesn't repeat it), or
 * what the case is waiting for.
 * @param detail - the case
 * @returns one or two sentences
 */
export function withAPersonText(detail: WithAPersonCase): string {
  const { summary, evidence, screeningMatch, escalation } = detail

  if (summary.status === CaseStatus.Closed) return closedText(detail)
  if (screeningMatch) return 'Sanctions screening matched this payment, so a compliance specialist decides.'
  if (evidence.sanctionsHold) return 'A proposed resend matched the sanctions list, so a compliance specialist decides.'
  if (summary.route === CaseRoute.Compliance) {
    return 'The payment was stopped for a compliance reason, so a compliance specialist decides.'
  }

  switch (summary.status) {
    case CaseStatus.New:
      return 'The case is waiting to be picked up.'
    case CaseStatus.Processing:
      return 'The agent is still working on this case.'
    case CaseStatus.AwaitingInfo:
      return 'The customer was asked for details. The case continues when they reply.'
    case CaseStatus.NeedsReview:
      return 'There is no open proposal on this case yet.'
    case CaseStatus.Escalated:
      if (escalation === null) return 'This case was escalated, so an operations specialist chooses a fix.'

      return escalation.kind === EscalationKind.Rejected
        ? `${auditActorText(escalation.actor)} rejected the proposed fix: ${sentence(escalation.reason)} An operations specialist chooses another.`
        : `Escalated by ${auditActorText(escalation.actor)}: ${sentence(escalation.reason)} An operations specialist chooses a fix.`
    default:
      return assertNever(summary.status)
  }
}

/** The party, and what screening compared, in words. */
const MATCHED_ON_LABEL: Record<MatchBasis, string> = {
  [MatchBasis.Name]: 'name',
  [MatchBasis.WalletAddress]: 'wallet address',
}

const PERCENT = 100

/**
 * What sanctions screening matched, for the compliance specialist.
 * @param match - the match
 * @returns for example `The beneficiary's name "Viktor A. Morozoff" is 93% similar to "Viktor Morozov" on the OFAC SDN list.`
 */
export function screeningText(match: ScreeningMatchView): string {
  const party = match.party === PartyRole.Debtor ? "The sender's" : "The beneficiary's"
  const similar = `${Math.round(match.score * PERCENT)}% similar to`

  return `${party} ${MATCHED_ON_LABEL[match.basis]} "${match.matchedOn}" is ${similar} "${match.listedName}" on the ${match.program} list.`
}
