import type { ApprovalsRequired } from './approvalsRequired'
import type { BlockCode } from './blockCode'

/** Outcome of checking a proposal. */
export type PolicyDecision = PolicyAllowed | PolicyBlocked

/** The proposal may proceed once it has `approvalsRequired` approvals (none for `escalate`). */
export interface PolicyAllowed {
  readonly type: 'policyAllowed'
  readonly approvalsRequired: ApprovalsRequired
  readonly reason: string
}

/** The proposal breaks a policy. */
export interface PolicyBlocked {
  readonly type: 'policyBlocked'
  readonly code: BlockCode
  readonly reason: string
}
