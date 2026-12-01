import { AuditDecision, CaseRoute, CaseStatus, FixAction } from '../../contract/cases/caseEnums'
import { Confidence } from '../../contract/gateway/proposal'
import { SepaReasonCode, StablecoinReasonCode, type ReasonCode } from '../../contract/rails/reasonCodes'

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
