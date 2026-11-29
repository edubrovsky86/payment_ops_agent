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

/** Payment lifecycle states (docs/domain.md). */
export const PaymentStatus = {
  Created: 'created',
  Rejected: 'rejected',
  Submitted: 'submitted',
  Settled: 'settled',
  Failed: 'failed',
  Returned: 'returned',
  Resolved: 'resolved',
} as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]

/** The only fixes the gateway can carry out. */
export const FixAction = {
  ReturnToSender: 'return_to_sender',
  ResendCorrected: 'resend_corrected',
  RequestInfo: 'request_info',
  Escalate: 'escalate',
} as const
export type FixAction = (typeof FixAction)[keyof typeof FixAction]

/** Who created a proposal. */
export const ProposalSource = {
  Rules: 'rules',
  Agent: 'agent',
  Human: 'human',
} as const
export type ProposalSource = (typeof ProposalSource)[keyof typeof ProposalSource]

/** Proposal lifecycle. At most one proposal per case is `open`. */
export const ProposalStatus = {
  Open: 'open',
  Approved: 'approved',
  Rejected: 'rejected',
  Superseded: 'superseded',
} as const
export type ProposalStatus = (typeof ProposalStatus)[keyof typeof ProposalStatus]

/** A reviewer's decision on a proposal. */
export const ApprovalDecision = {
  Approve: 'approve',
  Reject: 'reject',
} as const
export type ApprovalDecision = (typeof ApprovalDecision)[keyof typeof ApprovalDecision]

/** Roles of the mock login. */
export const Role = {
  Ops: 'ops',
  Compliance: 'compliance',
} as const
export type Role = (typeof Role)[keyof typeof Role]

/** The simulated rails. */
export const RailName = {
  Sepa: 'sepa',
  Stablecoin: 'stablecoin',
} as const
export type RailName = (typeof RailName)[keyof typeof RailName]

/** How sure the rule or the agent is of its proposal. */
export const Confidence = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
} as const
export type Confidence = (typeof Confidence)[keyof typeof Confidence]

/** Outcome of a gateway check, as recorded in the audit log. */
export const AuditDecision = {
  Allowed: 'allowed',
  Blocked: 'blocked',
} as const
export type AuditDecision = (typeof AuditDecision)[keyof typeof AuditDecision]

/** Whose money an account holds. */
export const AccountKind = {
  Customer: 'customer',
  System: 'system',
} as const
export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind]

/** Why a ledger transaction was posted: one value per posting in docs/domain.md. Stored values never change. */
export const LedgerReason = {
  PaymentHold: 'payment_hold',
  PaymentRelease: 'payment_release',
  PaymentSettle: 'payment_settle',
  PaymentFail: 'payment_fail',
  PaymentReturn: 'payment_return',
  FixReturnToSender: 'fix_return_to_sender',
  FixResendCorrected: 'fix_resend_corrected',
  Reversal: 'reversal',
} as const
export type LedgerReason = (typeof LedgerReason)[keyof typeof LedgerReason]
