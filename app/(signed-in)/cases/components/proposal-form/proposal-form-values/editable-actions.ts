import { FixAction } from '../../../../../../contract/cases/case-enums.consts'

import type { EditableAction } from '../proposal-form.types'

/** The actions a reviewer can edit, in display order. `escalate` is the agent's alone. */
const EDITABLE_ACTIONS: readonly EditableAction[] = [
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
export function editableActions(allowed: readonly FixAction[]): readonly EditableAction[] {
  return EDITABLE_ACTIONS.filter((action) => allowed.includes(action))
}
