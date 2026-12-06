/** Case lifecycle states. `approved`, `rejected` and `superseded` are proposal statuses, not case statuses. */
export const CaseStatus = {
  New: 'new',
  Processing: 'processing',
  NeedsReview: 'needs_review',
  AwaitingInfo: 'awaiting_info',
  Escalated: 'escalated',
  Closed: 'closed',
} as const
export type CaseStatus = (typeof CaseStatus)[keyof typeof CaseStatus]

/** Who handles a case. Screening sets `compliance` before rules or the agent see the case. */
export const CaseRoute = {
  Rules: 'rules',
  Agent: 'agent',
  Compliance: 'compliance',
} as const
export type CaseRoute = (typeof CaseRoute)[keyof typeof CaseRoute]

/** The only fixes the gateway can carry out. */
export const FixAction = {
  ReturnToSender: 'return_to_sender',
  ResendCorrected: 'resend_corrected',
  RequestInfo: 'request_info',
  Escalate: 'escalate',
} as const
export type FixAction = (typeof FixAction)[keyof typeof FixAction]

/** Outcome of a gateway check, as recorded in the audit log. */
export const AuditDecision = {
  Allowed: 'allowed',
  Blocked: 'blocked',
} as const
export type AuditDecision = (typeof AuditDecision)[keyof typeof AuditDecision]
