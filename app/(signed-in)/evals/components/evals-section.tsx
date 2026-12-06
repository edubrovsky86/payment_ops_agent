import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { ErrorState } from '../../../components/states/error-state'
import { EvalRuns } from './eval-runs'
import { RunMockEvalsButton } from './run-mock-evals-button'

/** Loads the latest eval runs. The run button stays usable when they fail to load. */
export async function EvalsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getEvals())

  return (
    <div className="grid gap-6">
      <RunMockEvalsButton />
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : (
        <EvalRuns evals={result.value} />
      )}
    </div>
  )
}
