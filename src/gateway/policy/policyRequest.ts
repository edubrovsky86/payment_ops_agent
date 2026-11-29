import type { CaseRoute } from '../../types/caseRoute'
import type { FixAction } from '../../types/fixAction'
import type { ProposalSource } from '../../types/proposalSource'
import type { Role } from '../../types/role'
import type { EvidenceBundle } from '../../types/evidenceBundle'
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

/** A reviewer's attempt to approve an open proposal. */
export interface ApprovalRequest {
  readonly action: FixAction
  readonly route: CaseRoute
  readonly proposer: PolicyActor
  readonly approver: UserActor
}
