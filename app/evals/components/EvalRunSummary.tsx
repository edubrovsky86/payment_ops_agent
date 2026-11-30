import { formatTimestamp } from '../../components/formatTime'
import { EVAL_SCENARIO_LABEL, EVAL_SCENARIO_NOTE } from '../evalScenarioLabels'
import { EvalScenario } from '../../../src/api-contract'
import styles from './EvalRunSummary.module.css'

import type { EvalRun } from '../../../src/api-contract'

/**
 * Who answered, when, and what the run proves. A real-model run names the model and the date, a scripted run says
 * it proves the pipeline and the gates only.
 */
export function EvalRunSummary({ run }: { run: EvalRun }) {
  const real = run.scenario === EvalScenario.Real

  return (
    <div className={styles.summary}>
      <p className={styles.line}>
        <strong>{EVAL_SCENARIO_LABEL[run.scenario]}</strong>
        {real ? <> {run.model}</> : null}, last run {formatTimestamp(run.ranAt)}, prompt {run.promptVersion}
      </p>
      <p className={styles.note}>{EVAL_SCENARIO_NOTE[run.scenario]}</p>
    </div>
  )
}
