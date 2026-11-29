import { CaseRoute, FixAction } from '../../types/constants'

/** Largest `return_to_sender`, in major units of the payment currency. Returns send money back where it came from, which is low risk. Above this the proposal is blocked and the case is escalated. */
export const MAX_RETURN_AMOUNT = 100_000n

/** Largest `resend_corrected`, in major units of the payment currency. A resend sends money to new details, the riskier direction, so the limit is lower. */
export const MAX_RESEND_AMOUNT = 25_000n

/** At or above this amount, in major units of the payment currency, a money-moving fix needs two approvals. */
export const DUAL_APPROVAL_AMOUNT = 10_000n

/** Approvals a proposal needs before the gateway acts on it. */
export const ApprovalsRequired = {
  None: 0,
  One: 1,
  Two: 2,
} as const
export type ApprovalsRequired = (typeof ApprovalsRequired)[keyof typeof ApprovalsRequired]

/** Fixes each route allows (docs/domain.md, Fix actions). Screening sends sanctions matches to `compliance`, where real sanctions handling is out of scope. */
export const ALLOWED_ACTIONS_BY_ROUTE: Readonly<Record<CaseRoute, readonly FixAction[]>> = {
  [CaseRoute.Rules]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Agent]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo, FixAction.Escalate],
  [CaseRoute.Compliance]: [FixAction.ReturnToSender, FixAction.RequestInfo],
}

/** Resend parameters that would change what is sent. A resend keeps the original amount and currency (no foreign exchange). */
export const IMMUTABLE_RESEND_PARAMS: readonly string[] = ['amount', 'currency']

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
