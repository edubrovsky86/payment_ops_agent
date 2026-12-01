import { EmptyState } from '../../../components/EmptyState'
import { getServerApiClient } from '../../../api-client/serverApiClient'
import { Box } from '../../../components/ui/Box'
import { EvalRunView } from './EvalRunView'
import { StressSummaryPanel } from './StressSummaryPanel'
import { RunMockEvalsButton } from './RunMockEvalsButton'
import styles from './EvalsSection.module.css'

/**
 * Loads the latest eval runs and shows the scripted run first, then the obedient-model run and the real-model run
 * when they exist. Before the first run it offers to start one.
 */
export async function EvalsSection() {
  const { latestRun, injectedRun, realRun } = await (await getServerApiClient()).getEvals()

  return (
    <Box className={styles.stack}>
      <RunMockEvalsButton />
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
    </Box>
  )
}
