import { BlockCode } from '../../../../contract/gateway/policyDecision.types'
import { CaseRoute, FixAction } from '../../../../contract/cases/case.enums'
import { Role } from '../../../../contract/auth/session.types'
import { describeActor, isAgent, PolicyActorType } from '../../shared/policyActor'
import { blocked } from './blocked'

import type { PolicyBlocked } from '../../../../contract/gateway/policyDecision.types'
import type { PolicyActor } from '../../shared/policyActor'

/** Rules only work route `rules` and the agent only route `agent`. Users may propose on any route. */
function isProposerForRoute(proposer: PolicyActor, route: CaseRoute): boolean {
  if (proposer.type === PolicyActorType.UserActor) return true
  return proposer.source === route
}

export function checkProposer(action: FixAction, route: CaseRoute, proposer: PolicyActor): PolicyBlocked | undefined {
  if (action === FixAction.Escalate && !isAgent(proposer)) {
    return blocked(BlockCode.EscalateAgentOnly, 'Only the agent can escalate')
  }

  if (!isProposerForRoute(proposer, route)) {
    return blocked(BlockCode.ProposerNotForRoute, `${describeActor(proposer)} cannot propose on route ${route}`)
  }

  if (
    route === CaseRoute.Compliance &&
    !(proposer.type === PolicyActorType.UserActor && proposer.role === Role.Compliance)
  ) {
    return blocked(BlockCode.RoleNotPermitted, 'Compliance cases are handled by the compliance role only')
  }

  return undefined
}
