import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { ReversalRequestList } from './reversals/reversal-request-list/ReversalRequestList'

const TITLE = 'Reversal requests'
const NO_REQUESTS = 'No reversal is waiting for approval.'

/** Loads the open reversal requests this role may see. */
export async function ReversalRequestsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReversalRequests())

  const content =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : result.value.requests.length === 0 ? (
      <EmptyState message={NO_REQUESTS} />
    ) : (
      <ReversalRequestList requests={result.value.requests} />
    )

  return <Panel title={TITLE}>{content}</Panel>
}
