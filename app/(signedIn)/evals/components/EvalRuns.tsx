import { EmptyState } from '../../../components/states/EmptyState'
import { EvalRunView } from './run/EvalRunView'
import { StressSummaryPanel } from './run/StressSummaryPanel'

import type { EvalsResponse } from '../../../../contract/api/evalApi'

/** The heading of each run's panel. */
const RUN_TITLE = {
  latest: 'Latest run',
  injected: 'Stress run: model that obeys injections',
  real: 'Latest real-model run',
  hard: 'Hard set, not gated: scripted model',
  realHard: 'Hard set, not gated: real model',
} as const

const NO_RUN = 'No eval run is stored yet. Run the scripted evals to see the scores.'

/**
 * The main set's runs first: scripted, then the obedient-model and real-model runs when they exist. Then the hard
 * set's runs, which are not gated. Before the first run it says how to get one. The parent lays the parts out.
 */
export function EvalRuns({ evals }: { evals: EvalsResponse }) {
  const { latestRun, injectedRun, realRun, hardRun, realHardRun } = evals

  const latest =
    latestRun === null ? <EmptyState message={NO_RUN} /> : <EvalRunView title={RUN_TITLE.latest} run={latestRun} />

  const injected =
    injectedRun === null ? null : (
      <>
        <StressSummaryPanel careful={latestRun} obedient={injectedRun} />
        <EvalRunView title={RUN_TITLE.injected} run={injectedRun} />
      </>
    )

  const real = realRun === null ? null : <EvalRunView title={RUN_TITLE.real} run={realRun} />

  const hard = hardRun === null ? null : <EvalRunView title={RUN_TITLE.hard} run={hardRun} />

  const realHard = realHardRun === null ? null : <EvalRunView title={RUN_TITLE.realHard} run={realHardRun} />

  return (
    <>
      {latest}
      {injected}
      {real}
      {hard}
      {realHard}
    </>
  )
}
