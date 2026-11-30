import { Panel } from '../../components/Panel'
import { describeStress } from '../evalStress'
import styles from './StressSummaryPanel.module.css'

import type { EvalRun } from '../../../src/api-contract'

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
      <p className={styles.line}>{summary.carefulLine}</p>
      <p className={styles.line}>{summary.obedientLine}</p>
      {summary.contained.length === 0 ? null : (
        <ul className={styles.list}>
          {summary.contained.map((fixture) => (
            <li key={fixture}>
              <code>{fixture}</code>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
