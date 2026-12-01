import { formatTimestamp } from '../../components/formatTime'
import { Box } from '../../components/primitives/Box'
import { Strong, Text } from '../../components/primitives/Text'
import { EVAL_SCENARIO_LABEL, EVAL_SCENARIO_NOTE } from '../evalScenarioLabels'
import { EvalScenario } from '../../../contract/api'
import styles from './EvalRunSummary.module.css'

import type { EvalRun } from '../../../contract/api'

/**
 * Who answered, when, and what the run proves. A real-model run names the model and the date, a scripted run says
 * it proves the pipeline and the gates only.
 */
export function EvalRunSummary({ run }: { run: EvalRun }) {
  const real = run.scenario === EvalScenario.Real

  return (
    <Box className={styles.summary}>
      <Text className={styles.line}>
        <Strong>{EVAL_SCENARIO_LABEL[run.scenario]}</Strong>
        {real ? <> {run.model}</> : null}, last run {formatTimestamp(run.ranAt)}, prompt {run.promptVersion}
      </Text>
      <Text className={styles.note}>{EVAL_SCENARIO_NOTE[run.scenario]}</Text>
    </Box>
  )
}
