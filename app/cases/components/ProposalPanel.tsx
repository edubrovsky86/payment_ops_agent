import type { ProposalView } from '../../../src/api-contract'
import { FIX_ACTION_LABEL } from '../../components/caseLabels'
import { humanizeKey } from '../../components/humanizeKey'
import { Panel } from '../../components/Panel'
import { ConfidenceBadge } from './ConfidenceBadge'
import styles from './ProposalPanel.module.css'

/** The proposed fix: action, its parameters, confidence and where it came from. */
export function ProposalPanel({ view }: { view: ProposalView }) {
  const { proposal } = view

  return (
    <Panel title="Proposal">
      <dl className={styles.facts}>
        <dt>Action</dt>
        <dd>{FIX_ACTION_LABEL[proposal.action]}</dd>
        {Object.entries(proposal.params).map(([key, value]) => (
          <div key={key} className={styles.param}>
            <dt>{humanizeKey(key)}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
        <dt>Confidence</dt>
        <dd>
          <ConfidenceBadge confidence={proposal.confidence} />
        </dd>
        <dt>Source</dt>
        <dd>
          {view.author} ({view.source}){view.model ? `, model ${view.model}` : ''}
          {view.promptVersion ? `, prompt ${view.promptVersion}` : ''}
        </dd>
      </dl>
    </Panel>
  )
}
