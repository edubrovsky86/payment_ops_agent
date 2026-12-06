import { BlockCode } from '../../../../contract/gateway/policy-decision.types'
import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'
import { isSanctionsHold } from '../sanctions-hold'
import { blocked } from './blocked'

import type { PolicyBlocked } from '../../../../contract/gateway/policy-decision.types'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'

/**
 * Fixes each route allows (src/gateway/README.md, Fix actions). A compliance case for a regulatory reason (`RR04`, a flagged
 * address) can be returned or asked about; a sanctions match is narrower (`SANCTIONS_HOLD_ACTIONS`).
 */
const ALLOWED_ACTIONS_BY_ROUTE: Readonly<Record<CaseRoute, readonly FixAction[]>> = {
  [CaseRoute.Rules]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Agent]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo, FixAction.Escalate],
  [CaseRoute.Compliance]: [FixAction.ReturnToSender, FixAction.RequestInfo],
}

/**
 * Fixes a sanctions match allows: the funds are held in suspense, and the one exit is a return once compliance has
 * cleared a false positive (two approvals, each with a note). No customer-facing action: `request_info` would tip
 * the customer off. Freezing and reporting a confirmed match are out of scope.
 */
export const SANCTIONS_HOLD_ACTIONS: readonly FixAction[] = [FixAction.ReturnToSender]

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
