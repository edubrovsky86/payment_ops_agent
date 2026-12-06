/** Outcome of checking a proposal. */
export type PolicyDecision = PolicyAllowed | PolicyBlocked

/** Tags of `PolicyDecision`. */
export const PolicyDecisionType = {
  PolicyAllowed: 'policyAllowed',
  PolicyBlocked: 'policyBlocked',
} as const

/** The proposal may proceed once it has `approvalsRequired` approvals (none for `escalate`). */
export interface PolicyAllowed {
  readonly type: typeof PolicyDecisionType.PolicyAllowed
  readonly approvalsRequired: ApprovalsRequired
  readonly reason: string
}

/** The proposal breaks a policy. */
export interface PolicyBlocked {
  readonly type: typeof PolicyDecisionType.PolicyBlocked
  readonly code: BlockCode
  readonly reason: string
}

/** Why the gateway blocked a proposal or an approval. Stored in the audit log, so values never change. */
export const BlockCode = {
  ActionNotAllowedOnRoute: 'action_not_allowed_on_route',
  RoleNotPermitted: 'role_not_permitted',
  EscalateAgentOnly: 'escalate_agent_only',
  ResendChangesAmountOrCurrency: 'resend_changes_amount_or_currency',
  AmountAboveLimit: 'amount_above_limit',
  AuthorCannotApprove: 'author_cannot_approve',
  NoApprovalNeeded: 'no_approval_needed',
  ProposerNotForRoute: 'proposer_not_for_route',
  SanctionsMatch: 'sanctions_match',
} as const
export type BlockCode = (typeof BlockCode)[keyof typeof BlockCode]

/** Approvals a proposal needs before the gateway acts on it. */
export const ApprovalsRequired = {
  None: 0,
  One: 1,
  Two: 2,
} as const
export type ApprovalsRequired = (typeof ApprovalsRequired)[keyof typeof ApprovalsRequired]
