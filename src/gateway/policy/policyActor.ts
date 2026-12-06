import { ProposalSource } from '../../../contract/gateway/proposal.types'

import type { Role } from '../../../contract/auth/session.types'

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

/** Whether the actor is the agent, the only one that may escalate. */
export function isAgent(actor: PolicyActor): boolean {
  return actor.type === PolicyActorType.SystemActor && actor.source === ProposalSource.Agent
}

/** The actor as a reason names it: `User <name>` or `The <source> actor`. */
export function describeActor(actor: PolicyActor): string {
  return actor.type === PolicyActorType.UserActor ? `User ${actor.name}` : `The ${actor.source} actor`
}
