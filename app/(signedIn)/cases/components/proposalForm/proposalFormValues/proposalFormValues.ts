import type { ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import { assertNever } from '../../../../../../contract/errors/assertNever'
import { FixAction } from '../../../../../../contract/cases/case.enums'

import type { Confidence } from '../../../../../../contract/gateway/proposal.types'
import type { ReviewerAction } from '../../../../../../contract/gateway/routeActions'

/**
 * What the proposal form holds. Every field is text, as typed. A new fix starts with no action and no confidence
 * chosen (null), so the reviewer picks both instead of accepting a default.
 */
export interface ProposalFormValues {
  readonly action: ReviewerAction | null
  readonly confidence: Confidence | null
  readonly reasoning: string
  readonly creditorName: string
  readonly creditorAccount: string
  readonly network: string
  readonly message: string
}

/**
 * Starting values of the form: the open proposal's, or nothing chosen when there is none or its action is no longer
 * allowed.
 * @param view - the case's open proposal, if any
 * @param allowed - the case's reviewer actions
 * @returns the form values
 */
export function initialFormValues(view: ProposalView | null, allowed: readonly FixAction[]): ProposalFormValues {
  const empty: ProposalFormValues = {
    action: null,
    confidence: null,
    reasoning: '',
    creditorName: '',
    creditorAccount: '',
    network: '',
    message: '',
  }

  const proposal = view?.proposal

  if (proposal === undefined || proposal.action === FixAction.Escalate || !allowed.includes(proposal.action))
    return empty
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
