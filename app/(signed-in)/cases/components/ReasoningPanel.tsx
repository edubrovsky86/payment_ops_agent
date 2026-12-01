import type { Proposal } from '../../../../contract/gateway/proposal'
import { Panel } from '../../../components/ui/Panel'

/** Why the proposal was made and which evidence it cites. */
export function ReasoningPanel({ proposal }: { proposal: Proposal }) {
  return (
    <Panel title="Reasoning">
      <p className="mt-0">{proposal.reasoning}</p>
      {proposal.evidenceRefs.length > 0 ? (
        <p className="mb-0 text-sm text-muted">Evidence: {proposal.evidenceRefs.join(', ')}</p>
      ) : null}
    </Panel>
  )
}
