import type { ProposalSource } from '../../../contract/gateway/proposalSource'
import type { Role } from '../../../contract/auth/role'

/** Who or what made a proposal or an approval. */
export type PolicyActor = SystemActor | UserActor

export const SystemActor = 'systemActor'
/** The rules engine or the agent. */
export interface SystemActor {
  readonly type: typeof SystemActor
  readonly source: typeof ProposalSource.Rules | typeof ProposalSource.Agent
}

export const UserActor = 'userActor'
/** A logged-in reviewer. The name is the reviewer identity. */
export interface UserActor {
  readonly type: typeof UserActor
  readonly name: string
  readonly role: Role
}
