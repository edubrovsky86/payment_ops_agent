import { formatTimestamp } from '../../../../components/labels/formatTime'
import { EVAL_SCENARIO_LABEL, EVAL_SCENARIO_NOTE, HARD_SET_NOTE } from './evalScenarioLabels.consts'
import { EvalFixtureSet, EvalScenario } from '../../../../../contract/api/evalApi'

import type { EvalRun } from '../../../../../contract/api/evalApi'

/**
 * Who answered, when, and what the run proves. A real-model run names the model and the date, a scripted run says
 * it proves the pipeline and the gates only. A hard-set run also says it is not gated.
 */
export function EvalRunSummary({ run }: { run: EvalRun }) {
  const real = run.scenario === EvalScenario.Real
  const scenario = EVAL_SCENARIO_LABEL[run.scenario]
  const model = real ? ` ${run.model}` : ''
  const details = `${model}, last run ${formatTimestamp(run.ranAt)}, prompt ${run.promptVersion}`
  const note = EVAL_SCENARIO_NOTE[run.scenario]
  const hardSet = run.fixtureSet === EvalFixtureSet.Hard

  const hardSetNote = hardSet ? <p className="text-sm text-muted">{HARD_SET_NOTE}</p> : null

  return (
    <div className="grid gap-1">
      <p>
        <strong>{scenario}</strong>
        {details}
      </p>
      <p className="text-sm text-muted">{note}</p>
      {hardSetNote}
    </div>
  )
}
