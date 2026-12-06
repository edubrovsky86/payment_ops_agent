import { Panel } from '../../../../components/ui/Panel'
import { listFailures } from './evalFailures'
import { EvalFailureList } from './eval-failure-list/EvalFailureList'
import { EvalRunSummary } from './EvalRunSummary'
import { EvalScoreTable } from './eval-score-table/EvalScoreTable'
import { KnownGapNote } from './KnownGapNote'

import type { EvalRun } from '../../../../../contract/api/evalApi'

/** Props of `EvalRunView`. */
interface EvalRunViewProps {
  readonly title: string
  readonly run: EvalRun
}

/** The headings of the two failure lists. */
const FAILURES_TITLE = {
  rulesAndAgent: 'Not resolved by rules + agent',
  rulesOnly: 'Not resolved by rules only',
} as const

/** One eval run: what it proves, the two configurations side by side and the fixtures that failed. */
export function EvalRunView({ title, run }: EvalRunViewProps) {
  const agentFailures = listFailures(run, 'rulesAndAgent')
  const rulesFailures = listFailures(run, 'rulesOnly')

  return (
    <Panel title={title}>
      <div className="grid gap-4">
        <EvalRunSummary run={run} />
        <EvalScoreTable run={run} />
        <KnownGapNote count={run.rulesAndAgent.knownGapCount} />
        <EvalFailureList title={FAILURES_TITLE.rulesAndAgent} failures={agentFailures} />
        <EvalFailureList title={FAILURES_TITLE.rulesOnly} failures={rulesFailures} />
      </div>
    </Panel>
  )
}
