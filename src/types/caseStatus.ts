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
