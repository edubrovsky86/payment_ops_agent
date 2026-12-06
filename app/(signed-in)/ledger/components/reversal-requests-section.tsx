import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { EmptyState } from '../../../components/states/empty-state'
import { ErrorState } from '../../../components/states/error-state'
import { Panel } from '../../../components/ui/panel'
import { ReversalRequestList } from './reversals/reversal-request-list'

/** Loads the open reversal requests this role may see. */
export async function ReversalRequestsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReversalRequests())

  return (
    <Panel title="Reversal requests">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.requests.length === 0 ? (
        <EmptyState message="No reversal is waiting for approval." />
      ) : (
        <ReversalRequestList requests={result.value.requests} />
      )}
    </Panel>
  )
}
