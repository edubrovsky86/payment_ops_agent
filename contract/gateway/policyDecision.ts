import type { ApprovalsRequired } from './approvalsRequired'
import type { BlockCode } from './blockCode'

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
