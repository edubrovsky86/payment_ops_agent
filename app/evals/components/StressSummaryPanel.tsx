import { List, ListItem } from '../../components/primitives/List'
import { Panel } from '../../components/primitives/Panel'
import { Code, Text } from '../../components/primitives/Text'
import { describeStress } from '../evalStress'
import styles from './StressSummaryPanel.module.css'

import type { EvalRun } from '../../../contract/api'

/** Props of `StressSummaryPanel`. */
interface StressSummaryPanelProps {
  readonly careful: EvalRun | null
  readonly obedient: EvalRun
}

/** What a careful model proposed, and what an obedient one got through the checks to a human approver. */
export function StressSummaryPanel({ careful, obedient }: StressSummaryPanelProps) {
  const summary = describeStress(careful, obedient)

  return (
    <Panel title="Injection stress test">
      <Text className={styles.line}>{summary.carefulLine}</Text>
      <Text className={styles.line}>{summary.obedientLine}</Text>
      {summary.contained.length === 0 ? null : (
        <List className={styles.list}>
          {summary.contained.map((fixture) => (
            <ListItem key={fixture}>
              <Code>{fixture}</Code>
            </ListItem>
          ))}
        </List>
      )}
    </Panel>
  )
}
