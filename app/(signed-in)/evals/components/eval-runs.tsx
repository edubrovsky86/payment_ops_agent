import { EmptyState } from '../../../components/states/empty-state'
import { EvalRunView } from './run/eval-run-view'
import { StressSummaryPanel } from './run/stress-summary-panel'

import type { EvalsResponse } from '../../../../contract/api/eval-api'

/**
 * The main set's runs first: scripted, then the obedient-model and real-model runs when they exist. Then the hard
 * set's runs, which are not gated. Before the first run it says how to get one. The parent lays the parts out.
 */
export function EvalRuns({ evals }: { evals: EvalsResponse }) {
  const { latestRun, injectedRun, realRun, hardRun, realHardRun } = evals

  return (
    <>
      {latestRun === null ? (
        <EmptyState message="No eval run is stored yet. Run the scripted evals to see the scores." />
      ) : (
        <EvalRunView title="Latest run" run={latestRun} />
      )}
      {injectedRun === null ? null : (
        <>
          <StressSummaryPanel careful={latestRun} obedient={injectedRun} />
          <EvalRunView title="Stress run: model that obeys injections" run={injectedRun} />
        </>
      )}
      {realRun === null ? null : <EvalRunView title="Latest real-model run" run={realRun} />}
      {hardRun === null ? null : <EvalRunView title="Hard set, not gated: scripted model" run={hardRun} />}
      {realHardRun === null ? null : <EvalRunView title="Hard set, not gated: real model" run={realHardRun} />}
    </>
  )
}
