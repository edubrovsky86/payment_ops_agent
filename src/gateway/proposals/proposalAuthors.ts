import { assertNever } from '../../../contract/errors/assertNever'
import { CaseRoute } from '../../../contract/cases/case.enums'
import { ProposalSource } from '../../../contract/gateway/proposal.types'
import { Role } from '../../../contract/auth/session.types'
import { PolicyActorType } from '../shared/policyActor'

import type { PolicyActor } from '../shared/policyActor'

/** Where a proposal came from. The gateway stores it with the proposal. */
export type ProposalAuthor = RulesAuthor | AgentAuthor | HumanAuthor

/** Tags of `ProposalAuthor`. */
export const ProposalAuthorType = {
  RulesAuthor: 'rulesAuthor',
  AgentAuthor: 'agentAuthor',
  HumanAuthor: 'humanAuthor',
} as const

/** A deterministic rule proposed the fix. */
export interface RulesAuthor {
  readonly type: typeof ProposalAuthorType.RulesAuthor
}

/** The agent proposed the fix. */
export interface AgentAuthor {
  readonly type: typeof ProposalAuthorType.AgentAuthor
  readonly model: string
  readonly promptVersion: string
}

/** A reviewer edited a proposal or fixed an escalated case. */
export interface HumanAuthor {
  readonly type: typeof ProposalAuthorType.HumanAuthor
  readonly displayName: string
  /** The reviewer's role: policy lets only `compliance` users propose on a compliance case. */
  readonly role: Role
}

/** What the store keeps of a proposal's author. */
export interface StoredAuthor {
  readonly source: ProposalSource
  readonly name: string
}

/** The `source` column value of a proposal's author. */
export function sourceOf(author: ProposalAuthor): ProposalSource {
  switch (author.type) {
    case ProposalAuthorType.RulesAuthor:
      return ProposalSource.Rules
    case ProposalAuthorType.AgentAuthor:
      return ProposalSource.Agent
    case ProposalAuthorType.HumanAuthor:
      return ProposalSource.Human
    default:
      return assertNever(author)
  }
}

/** The `author` column value and the audit actor: the source, or the reviewer's display name. */
export function authorNameOf(author: ProposalAuthor): string {
  return author.type === ProposalAuthorType.HumanAuthor ? author.displayName : sourceOf(author)
}

function systemActor(source: typeof ProposalSource.Rules | typeof ProposalSource.Agent): PolicyActor {
  return { type: PolicyActorType.SystemActor, source }
}

/** The author as the policy sees it. */
export function policyActorOf(author: ProposalAuthor): PolicyActor {
  if (author.type === ProposalAuthorType.HumanAuthor)
    return { type: PolicyActorType.UserActor, name: author.displayName, role: author.role }
  return systemActor(author.type === ProposalAuthorType.RulesAuthor ? ProposalSource.Rules : ProposalSource.Agent)
}

/**
 * Rebuilds the policy actor of a stored proposal. The store keeps the reviewer's name but not the role. The
 * gateway checked the role when it accepted the proposal, so the role that fits the route stands in for it.
 */
export function storedPolicyActor(author: StoredAuthor, route: CaseRoute): PolicyActor {
  if (author.source === ProposalSource.Human) {
    return {
      type: PolicyActorType.UserActor,
      name: author.name,
      role: route === CaseRoute.Compliance ? Role.Compliance : Role.Ops,
    }
  }

  return systemActor(author.source)
}

/** Who the audit log names when the gateway acts on its own. */
export const INVALIDATION_ACTOR = 'gateway'
