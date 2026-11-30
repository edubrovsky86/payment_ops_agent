import { assertNever } from '../../contract/errors/unreachableError'
import { CaseRoute } from '../../contract/cases/caseRoute'
import { Confidence } from '../../contract/gateway/confidence'
import { FixAction } from '../../contract/cases/fixAction'
import { type ProposalView } from '../../contract/api'

import type { EditableAction } from './proposalFormSchemas'

/** What the proposal form holds. Every field is text, as typed. */
export interface ProposalFormValues {
  readonly action: EditableAction
  readonly confidence: Confidence
  readonly reasoning: string
  readonly creditorName: string
  readonly creditorAccount: string
  readonly network: string
  readonly message: string
}

const ACTIONS_FOR_ANY_ROUTE: readonly EditableAction[] = [FixAction.ReturnToSender, FixAction.RequestInfo]

/**
 * The actions a reviewer may pick. A compliance case allows only return to sender and request information
 * (docs/domain.md); the server enforces it too.
 * @param route - the route of the case
 * @returns the actions, in display order
 */
export function editableActions(route: CaseRoute): readonly EditableAction[] {
  return route === CaseRoute.Compliance ? ACTIONS_FOR_ANY_ROUTE : [FixAction.ResendCorrected, ...ACTIONS_FOR_ANY_ROUTE]
}

/**
 * Starting values of the form: the open proposal's, or an empty return to sender when there is none.
 * @param view - the case's open proposal, if any
 * @param route - the route of the case
 * @returns the form values
 */
export function initialFormValues(view: ProposalView | null, route: CaseRoute): ProposalFormValues {
  const empty: ProposalFormValues = {
    action: editableActions(route)[0] ?? FixAction.ReturnToSender,
    confidence: Confidence.High,
    reasoning: '',
    creditorName: '',
    creditorAccount: '',
    network: '',
    message: '',
  }

  const proposal = view?.proposal

  if (proposal === undefined || proposal.action === FixAction.Escalate) return empty
  const base = { ...empty, action: proposal.action, confidence: proposal.confidence, reasoning: proposal.reasoning }

  switch (proposal.action) {
    case FixAction.ReturnToSender:
      return base
    case FixAction.ResendCorrected:
      return {
        ...base,
        creditorName: proposal.params.creditorName ?? '',
        creditorAccount: proposal.params.creditorAccount ?? '',
        network: proposal.params.network ?? '',
      }
    case FixAction.RequestInfo:
      return { ...base, message: proposal.params.message }
    default:
      return assertNever(proposal)
  }
}
