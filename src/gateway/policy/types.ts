import type { ApprovalsRequired, BlockCode } from './constants'
import type { CaseRoute, FixAction, ProposalSource, Role } from '../../types/constants'
import type { EvidenceBundle } from '../../types/evidence'
import type { Proposal } from '../../types/proposal'

/** Who or what made a proposal or an approval. */
export type PolicyActor = SystemActor | UserActor

/** The rules engine or the agent. */
export interface SystemActor {
  readonly type: 'systemActor'
  readonly source: typeof ProposalSource.Rules | typeof ProposalSource.Agent
}

/** A logged-in reviewer. The name is the reviewer identity. */
export interface UserActor {
  readonly type: 'userActor'
  readonly name: string
  readonly role: Role
}

/** A proposal to check, with its evidence and its author. Parameters must already hold real values, not tokens. */
export interface PolicyRequest {
  readonly proposal: Proposal
  readonly evidence: EvidenceBundle
  readonly proposer: PolicyActor
}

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

/** A reviewer's attempt to approve an open proposal. */
export interface ApprovalRequest {
  readonly action: FixAction
  readonly route: CaseRoute
  readonly proposer: PolicyActor
  readonly approver: UserActor
}

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: 'approvalAllowed'
}

/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: 'approvalBlocked'
  readonly code: BlockCode
  readonly reason: string
}
