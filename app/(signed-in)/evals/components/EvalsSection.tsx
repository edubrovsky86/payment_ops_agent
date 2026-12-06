import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { ErrorState } from '../../../components/states/ErrorState'
import { EvalRuns } from './EvalRuns'
import { RunMockEvalsButton } from './RunMockEvalsButton'

/** Loads the latest eval runs. The run button stays usable when they fail to load. */
export async function EvalsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getEvals())

  const runs =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : (
      <EvalRuns evals={result.value} />
    )

  return (
    <div className="grid gap-6">
      <RunMockEvalsButton />
      {runs}
    </div>
  )
}
