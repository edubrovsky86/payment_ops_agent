import type { Proposal } from '../../../contract/gateway/proposal'
import { Panel } from '../../components/Panel'
import styles from './ReasoningPanel.module.css'

/** Why the proposal was made and which evidence it cites. */
export function ReasoningPanel({ proposal }: { proposal: Proposal }) {
  return (
    <Panel title="Reasoning">
      <p className={styles.reasoning}>{proposal.reasoning}</p>
      {proposal.evidenceRefs.length > 0 ? (
        <p className={styles.refs}>Evidence: {proposal.evidenceRefs.join(', ')}</p>
      ) : null}
    </Panel>
  )
}
