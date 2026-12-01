import type { ProposalView } from '../../../contract/api'
import { FIX_ACTION_LABEL } from '../../components/caseLabels'
import { humanizeKey } from '../../components/humanizeKey'
import { Description, DescriptionGroup, DescriptionList, Term } from '../../components/primitives/DescriptionList'
import { Panel } from '../../components/primitives/Panel'
import { ConfidenceBadge } from './ConfidenceBadge'
import styles from './ProposalPanel.module.css'

/** The proposed fix: action, its parameters, confidence and where it came from. */
export function ProposalPanel({ view }: { view: ProposalView }) {
  const { proposal } = view

  return (
    <Panel title="Proposal">
      <DescriptionList className={styles.facts}>
        <Term>Action</Term>
        <Description>{FIX_ACTION_LABEL[proposal.action]}</Description>
        {Object.entries(proposal.params).map(([key, value]) => (
          <DescriptionGroup key={key} className={styles.param}>
            <Term>{humanizeKey(key)}</Term>
            <Description>{String(value)}</Description>
          </DescriptionGroup>
        ))}
        <Term>Confidence</Term>
        <Description>
          <ConfidenceBadge confidence={proposal.confidence} />
        </Description>
        <Term>Source</Term>
        <Description>
          {view.author} ({view.source}){view.model ? `, model ${view.model}` : ''}
          {view.promptVersion ? `, prompt ${view.promptVersion}` : ''}
        </Description>
      </DescriptionList>
    </Panel>
  )
}
