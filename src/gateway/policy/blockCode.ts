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
} as const
export type BlockCode = (typeof BlockCode)[keyof typeof BlockCode]
