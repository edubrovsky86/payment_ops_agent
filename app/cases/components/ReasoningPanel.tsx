import type { Proposal } from '../../../contract/gateway/proposal'
import { Panel } from '../../components/primitives/Panel'
import { Text } from '../../components/primitives/Text'
import styles from './ReasoningPanel.module.css'

/** Why the proposal was made and which evidence it cites. */
export function ReasoningPanel({ proposal }: { proposal: Proposal }) {
  return (
    <Panel title="Reasoning">
      <Text className={styles.reasoning}>{proposal.reasoning}</Text>
      {proposal.evidenceRefs.length > 0 ? (
        <Text className={styles.refs}>Evidence: {proposal.evidenceRefs.join(', ')}</Text>
      ) : null}
    </Panel>
  )
}
