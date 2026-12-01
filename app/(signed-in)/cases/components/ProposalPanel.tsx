import type { ProposalView } from '../../../../contract/api'
import { FIX_ACTION_LABEL } from '../../../components/caseLabels'
import { humanizeKey } from '../../../components/humanizeKey'
import { Panel } from '../../../components/ui/Panel'
import { ConfidenceLabel } from './ConfidenceLabel'
import { Fact, FactList } from './FactList'

/** The proposed fix: action, its parameters, confidence and where it came from. */
export function ProposalPanel({ view }: { view: ProposalView }) {
  const { proposal } = view

  return (
    <Panel title="Proposal">
      <FactList>
        <Fact term="Action">{FIX_ACTION_LABEL[proposal.action]}</Fact>
        {Object.entries(proposal.params).map(([key, value]) => (
          <Fact key={key} term={humanizeKey(key)}>
            {String(value)}
          </Fact>
        ))}
        <Fact term="Confidence">
          <ConfidenceLabel confidence={proposal.confidence} />
        </Fact>
        <Fact term="Source">
          {view.author} ({view.source}){view.model ? `, model ${view.model}` : ''}
          {view.promptVersion ? `, prompt ${view.promptVersion}` : ''}
        </Fact>
      </FactList>
    </Panel>
  )
}
