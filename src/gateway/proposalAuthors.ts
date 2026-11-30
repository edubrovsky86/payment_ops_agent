import { UnreachableError } from '../errors'
import { CaseRoute } from '../../contract/cases/caseRoute'
import { ProposalSource } from '../../contract/gateway/proposalSource'
import { Role } from '../../contract/auth/role'

import type { PolicyActor } from './policy'

/** Where a proposal came from. The gateway stores it with the proposal. */
export type ProposalAuthor = RulesAuthor | AgentAuthor | HumanAuthor

/** A deterministic rule proposed the fix. */
export interface RulesAuthor {
  readonly type: 'rulesAuthor'
}

/** The agent proposed the fix. */
export interface AgentAuthor {
  readonly type: 'agentAuthor'
  readonly model: string
  readonly promptVersion: string
}

/** A reviewer edited a proposal or fixed an escalated case. */
export interface HumanAuthor {
  readonly type: 'humanAuthor'
  readonly displayName: string
  /** The reviewer's role: policy lets only `compliance` users propose on a compliance case. */
  readonly role: Role
}

/** The `source` column value of a proposal's author. */
export function sourceOf(author: ProposalAuthor): ProposalSource {
  switch (author.type) {
    case 'rulesAuthor':
      return ProposalSource.Rules
    case 'agentAuthor':
      return ProposalSource.Agent
    case 'humanAuthor':
      return ProposalSource.Human
    default:
      throw new UnreachableError(`Unhandled author: ${JSON.stringify(author satisfies never)}`)
  }
}

/** The `author` column value and the audit actor: the source, or the reviewer's display name. */
export function authorNameOf(author: ProposalAuthor): string {
  return author.type === 'humanAuthor' ? author.displayName : sourceOf(author)
}

/** The author as the policy sees it. */
export function policyActorOf(author: ProposalAuthor): PolicyActor {
  if (author.type === 'humanAuthor') return { type: 'userActor', name: author.displayName, role: author.role }
  return systemActor(author.type === 'rulesAuthor' ? ProposalSource.Rules : ProposalSource.Agent)
}

/** What the store keeps of a proposal's author. */
export interface StoredAuthor {
  readonly source: ProposalSource
  readonly name: string
}

/**
 * Rebuilds the policy actor of a stored proposal. The store keeps the reviewer's name but not the role. The
 * gateway checked the role when it accepted the proposal, so the role that fits the route stands in for it.
 */
export function storedPolicyActor(author: StoredAuthor, route: CaseRoute): PolicyActor {
  if (author.source === ProposalSource.Human) {
    return { type: 'userActor', name: author.name, role: route === CaseRoute.Compliance ? Role.Compliance : Role.Ops }
  }

  return systemActor(author.source)
}

function systemActor(source: typeof ProposalSource.Rules | typeof ProposalSource.Agent): PolicyActor {
  return { type: 'systemActor', source }
}
