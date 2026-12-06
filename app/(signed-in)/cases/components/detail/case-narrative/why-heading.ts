import { FixAction } from '../../../../../../contract/cases/case-enums.consts'

/** The heading over the proposal's reasoning, by fix. */
const WHY_HEADING: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'Why the money should go back',
  [FixAction.ResendCorrected]: 'Why send it again',
  [FixAction.RequestInfo]: 'Why ask the customer',
  [FixAction.Escalate]: 'Why a person should decide',
}

/**
 * The heading over the proposal's reasoning.
 * @param action - the proposed fix
 * @returns for example `Why the money should go back`
 */
export function whyHeading(action: FixAction): string {
  return WHY_HEADING[action]
}
