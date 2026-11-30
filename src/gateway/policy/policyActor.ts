import type { ProposalSource } from '../../../contract/gateway/proposalSource'
import type { Role } from '../../../contract/auth/role'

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
