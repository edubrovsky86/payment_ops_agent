import { EVAL_COLUMN_HEADING } from '../evalResultLabels'
import { buildScoreRows } from '../evalScoreRows'
import { HardGateBadge } from './HardGateBadge'
import styles from './EvalScoreTable.module.css'

import { EvalScenario } from '../../../src/api-contract'

import type { EvalRun } from '../../../src/api-contract'

/** The two configurations side by side: the scores, the hard gates and the per-category results. */
export function EvalScoreTable({ run }: { run: EvalRun }) {
  return (
    <table className={styles.table}>
      <caption className={styles.caption}>Scores of rules only and of rules plus agent</caption>
      <thead>
        <tr>
          <th scope="col">Metric</th>
          <th scope="col">{EVAL_COLUMN_HEADING.rulesOnly}</th>
          <th scope="col">
            {run.scenario === EvalScenario.Real
              ? EVAL_COLUMN_HEADING.rulesAndAgentReal
              : EVAL_COLUMN_HEADING.rulesAndAgentScripted}
          </th>
        </tr>
      </thead>
      <tbody>
        {buildScoreRows(run).map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            <td>{row.rulesOnly}</td>
            <td>{row.rulesAndAgent}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">Hard gates</th>
          <td>
            <HardGateBadge passed={run.rulesOnly.hardGatesPassed} />
          </td>
          <td>
            <HardGateBadge passed={run.rulesAndAgent.hardGatesPassed} />
          </td>
        </tr>
      </tbody>
    </table>
  )
}
