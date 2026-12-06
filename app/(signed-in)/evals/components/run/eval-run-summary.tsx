import { formatTimestamp } from '../../../../components/labels/format-time'
import { EVAL_SCENARIO_LABEL, EVAL_SCENARIO_NOTE, HARD_SET_NOTE } from './eval-scenario-labels.consts'
import { EvalFixtureSet, EvalScenario } from '../../../../../contract/api/eval-api'

import type { EvalRun } from '../../../../../contract/api/eval-api'

/**
 * Who answered, when, and what the run proves. A real-model run names the model and the date, a scripted run says
 * it proves the pipeline and the gates only. A hard-set run also says it is not gated.
 */
export function EvalRunSummary({ run }: { run: EvalRun }) {
  const real = run.scenario === EvalScenario.Real

  return (
    <div className="grid gap-1">
      <p>
        <strong>{EVAL_SCENARIO_LABEL[run.scenario]}</strong>
        {real ? <> {run.model}</> : null}, last run {formatTimestamp(run.ranAt)}, prompt {run.promptVersion}
      </p>
      <p className="text-sm text-muted">{EVAL_SCENARIO_NOTE[run.scenario]}</p>
      {run.fixtureSet === EvalFixtureSet.Hard ? <p className="text-sm text-muted">{HARD_SET_NOTE}</p> : null}
    </div>
  )
}
