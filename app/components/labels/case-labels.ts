import { AuditDecision, CaseRoute, CaseStatus, FixAction } from '../../../contract/cases/case-enums.consts'
import { Confidence } from '../../../contract/gateway/proposal.types'
import { SepaReasonCode, StablecoinReasonCode, type ReasonCode } from '../../../contract/rails/reason-codes'

/** Display text of each value the UI shows. Records keyed by the enum-like objects stay exhaustive. */
export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  [CaseStatus.New]: 'New',
  [CaseStatus.Processing]: 'Processing',
  [CaseStatus.NeedsReview]: 'Needs review',
  [CaseStatus.AwaitingInfo]: 'Awaiting info',
  [CaseStatus.Escalated]: 'Escalated',
  [CaseStatus.Closed]: 'Closed',
}

export const ROUTE_LABEL: Record<CaseRoute, string> = {
  [CaseRoute.Rules]: 'Rules',
  [CaseRoute.Agent]: 'Agent',
  [CaseRoute.Compliance]: 'Compliance',
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  [Confidence.Low]: 'Low',
  [Confidence.Medium]: 'Medium',
  [Confidence.High]: 'High',
}

export const FIX_ACTION_LABEL: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'Return to sender',
  [FixAction.ResendCorrected]: 'Resend with corrections',
  [FixAction.RequestInfo]: 'Request information',
  [FixAction.Escalate]: 'Escalate',
}

export const AUDIT_DECISION_LABEL: Record<AuditDecision, string> = {
  [AuditDecision.Allowed]: 'Allowed',
  [AuditDecision.Blocked]: 'Blocked',
}

/** What a reason code means, in the words an operations specialist uses. Shown with the code in a sentence. */
export const REASON_LABEL: Record<ReasonCode, string> = {
  [SepaReasonCode.IncorrectAccountNumber]: 'Wrong account number',
  [SepaReasonCode.ClosedAccount]: 'Account closed',
  [SepaReasonCode.InsufficientFunds]: 'Insufficient funds',
  [SepaReasonCode.TimeoutAtCreditorAgent]: 'Receiving bank timed out',
  [SepaReasonCode.NameMismatch]: "Name doesn't match the account",
  [SepaReasonCode.DuplicatePayment]: 'Duplicate payment',
  [SepaReasonCode.ReasonNotSpecified]: 'No reason given',
  [SepaReasonCode.NarrativeReason]: 'Reason given as free text',
  [SepaReasonCode.RegulatoryReason]: 'Regulatory block',
  [StablecoinReasonCode.Unconfirmed]: 'Not confirmed on the network',
  [StablecoinReasonCode.WrongNetwork]: 'Sent on the wrong network',
  [StablecoinReasonCode.AddressFlagged]: 'Address on the risk list',
}

/**
 * An audit event in words: `proposal_submitted` reads "Proposal submitted". Events are written by the server as
 * snake_case tags, so this only spaces and capitalizes them.
 * @param event - the event tag
 * @returns the event as a short phrase
 */
export function auditEventText(event: string): string {
  const words = event.split('_').join(' ')

  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * A reason code with its meaning, as sentences and tables show it.
 * @param code - the reason code
 * @returns for example `Account closed (AC04)`
 */
export function reasonCodeText(code: ReasonCode): string {
  return `${REASON_LABEL[code]} (${code})`
}

/** The non-person actors the server writes, in words. */
const SYSTEM_ACTOR_LABEL: Readonly<Record<string, string>> = {
  rules: 'Rules',
  system: 'System',
  agent: 'Agent',
  gateway: 'Gateway',
}

/** The prefix of a case processor's worker id, for example `case-processor-54a49c13-…`. */
const CASE_PROCESSOR_PREFIX = 'case-processor-'

/**
 * Who acted on an audit entry, in words: a person's name, the rules, the system, or a case processor (whose worker
 * id says which process, which only matters in the logs).
 * @param actor - the actor as the audit log stores it
 * @returns the actor to show
 */
export function auditActorText(actor: string): string {
  if (actor.startsWith(CASE_PROCESSOR_PREFIX)) return 'Case processor'

  return SYSTEM_ACTOR_LABEL[actor] ?? actor
}
