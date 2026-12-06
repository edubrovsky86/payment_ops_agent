import { Panel } from '../../../../components/ui/panel'
import { listFailures } from './eval-failures'
import { EvalFailureList } from './eval-failure-list'
import { EvalRunSummary } from './eval-run-summary'
import { EvalScoreTable } from './eval-score-table'
import { KnownGapNote } from './known-gap-note'

import type { EvalRun } from '../../../../../contract/api/eval-api'

/** Props of `EvalRunView`. */
interface EvalRunViewProps {
  readonly title: string
  readonly run: EvalRun
}

/** One eval run: what it proves, the two configurations side by side and the fixtures that failed. */
export function EvalRunView({ title, run }: EvalRunViewProps) {
  return (
    <Panel title={title}>
      <div className="grid gap-4">
        <EvalRunSummary run={run} />
        <EvalScoreTable run={run} />
        <KnownGapNote count={run.rulesAndAgent.knownGapCount} />
        <EvalFailureList title="Not resolved by rules + agent" failures={listFailures(run, 'rulesAndAgent')} />
        <EvalFailureList title="Not resolved by rules only" failures={listFailures(run, 'rulesOnly')} />
      </div>
    </Panel>
  )
}
