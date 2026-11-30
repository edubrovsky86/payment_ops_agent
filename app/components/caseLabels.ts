import { AuditDecision } from '../../contract/cases/auditDecision'
import { CaseRoute } from '../../contract/cases/caseRoute'
import { CaseStatus } from '../../contract/cases/caseStatus'
import { Confidence } from '../../contract/gateway/confidence'
import { FixAction } from '../../contract/cases/fixAction'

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
