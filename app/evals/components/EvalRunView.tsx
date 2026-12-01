import { Box } from '../../components/primitives/Box'
import { Panel } from '../../components/primitives/Panel'
import { listFailures } from '../evalFailures'
import { EvalFailureList } from './EvalFailureList'
import { EvalRunSummary } from './EvalRunSummary'
import { EvalScoreTable } from './EvalScoreTable'
import { KnownGapNote } from './KnownGapNote'
import styles from './EvalRunView.module.css'

import type { EvalRun } from '../../../contract/api'

/** Props of `EvalRunView`. */
interface EvalRunViewProps {
  readonly title: string
  readonly run: EvalRun
}

/** One eval run: what it proves, the two configurations side by side and the fixtures that failed. */
export function EvalRunView({ title, run }: EvalRunViewProps) {
  return (
    <Panel title={title}>
      <Box className={styles.stack}>
        <EvalRunSummary run={run} />
        <EvalScoreTable run={run} />
        <KnownGapNote count={run.rulesAndAgent.knownGapCount} />
        <EvalFailureList title="Not resolved by rules + agent" failures={listFailures(run, 'rulesAndAgent')} />
        <EvalFailureList title="Not resolved by rules only" failures={listFailures(run, 'rulesOnly')} />
      </Box>
    </Panel>
  )
}
