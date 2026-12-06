import { FixAction } from '../../../../../../contract/cases/case.enums'

import type { ReviewerAction } from '../../../../../../contract/gateway/routeActions'

/** The actions a reviewer can edit, in display order. `escalate` is the agent's alone. */
const EDITABLE_ACTIONS: readonly ReviewerAction[] = [
  FixAction.ResendCorrected,
  FixAction.ReturnToSender,
  FixAction.RequestInfo,
]

/**
 * The actions a reviewer may pick: those gateway policy allows on the case (`reviewerActions` of the case detail),
 * in display order. The server enforces them too.
 * @param allowed - the case's reviewer actions
 * @returns the actions, in display order
 */
export function editableActions(allowed: readonly FixAction[]): readonly ReviewerAction[] {
  return EDITABLE_ACTIONS.filter((action) => allowed.includes(action))
}
