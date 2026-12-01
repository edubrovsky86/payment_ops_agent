import type { ProposalSource } from '../../../contract/gateway/proposal'
import type { Role } from '../../../contract/auth/session'

/** Who or what made a proposal or an approval. */
export type PolicyActor = SystemActor | UserActor

/** Tags of `PolicyActor`. */
export const PolicyActorType = {
  SystemActor: 'systemActor',
  UserActor: 'userActor',
} as const

/** The rules engine or the agent. */
export interface SystemActor {
  readonly type: typeof PolicyActorType.SystemActor
  readonly source: typeof ProposalSource.Rules | typeof ProposalSource.Agent
}

/** A logged-in reviewer. The name is the reviewer identity. */
export interface UserActor {
  readonly type: typeof PolicyActorType.UserActor
  readonly name: string
  readonly role: Role
}
