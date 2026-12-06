import { BlockCode } from '../../../../contract/gateway/policyDecision.types'
import { ALLOWED_ACTIONS_BY_ROUTE, SANCTIONS_HOLD_ACTIONS } from '../../../../contract/gateway/routeActions'
import { isSanctionsHold } from '../sanctionsHold'
import { blocked } from './blocked'

import type { PolicyBlocked } from '../../../../contract/gateway/policyDecision.types'
import type { FixAction } from '../../../../contract/cases/case.enums'
import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle.types'

export function allowedActions(evidence: EvidenceBundle): readonly FixAction[] {
  return isSanctionsHold(evidence) ? SANCTIONS_HOLD_ACTIONS : ALLOWED_ACTIONS_BY_ROUTE[evidence.route]
}

export function checkRoute(action: FixAction, evidence: EvidenceBundle): PolicyBlocked | undefined {
  if (allowedActions(evidence).includes(action)) return undefined

  if (isSanctionsHold(evidence)) {
    return blocked(
      BlockCode.ActionNotAllowedOnRoute,
      `${action} is not allowed on a sanctions match: the funds are held, and only a cleared match is returned`,
    )
  }

  return blocked(BlockCode.ActionNotAllowedOnRoute, `${action} is not allowed on route ${evidence.route}`)
}
