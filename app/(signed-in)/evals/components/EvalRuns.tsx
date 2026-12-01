import { EmptyState } from '../../../components/EmptyState'
import { EvalRunView } from './EvalRunView'
import { StressSummaryPanel } from './StressSummaryPanel'

import type { EvalsResponse } from '../../../../contract/api'

/**
 * The scripted run first, then the obedient-model run and the real-model run when they exist. Before the first run
 * it says how to get one. The parent lays the parts out.
 */
export function EvalRuns({ evals: { latestRun, injectedRun, realRun } }: { evals: EvalsResponse }) {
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
    </>
  )
}
