import { ProposalSource } from '../../../../../../contract/gateway/proposal.types'
import { CONFIDENCE_LABEL } from '../../../../../components/labels/case-labels'
import { assertNever } from '../../../../../../contract/errors/assert-never'

import type { ProposalView } from '../../../../../../contract/api/case-detail-api.types'

/** The model and prompt version behind an agent proposal, in brackets, leaving out what wasn't recorded. */
function agentProvenance(view: ProposalView): string {
  const parts = [view.model, view.promptVersion ? `prompt ${view.promptVersion}` : null].filter((part) => part !== null)

  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

/**
 * Who proposed the fix and how sure they were. For the agent, also the model and prompt version that produced it.
 * @param view - the stored proposal
 * @returns for example `Proposed by the rules, high confidence`
 */
export function proposedBy(view: ProposalView): string {
  const confidence = `${CONFIDENCE_LABEL[view.proposal.confidence].toLowerCase()} confidence`

  switch (view.source) {
    case ProposalSource.Rules:
      return `Proposed by the rules, ${confidence}`
    case ProposalSource.Agent:
      return `Proposed by the agent${agentProvenance(view)}, ${confidence}`
    case ProposalSource.Human:
      return `Proposed by ${view.author}, ${confidence}`
    default:
      return assertNever(view.source)
  }
}
