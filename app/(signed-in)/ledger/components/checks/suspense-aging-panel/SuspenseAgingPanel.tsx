import { SectionResultType, type SectionResult } from '../../../../../api-client/settleCall'
import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledgerApi.types'
import { EmptyState } from '../../../../../components/states/EmptyState'
import { ErrorState } from '../../../../../components/states/ErrorState'
import { Panel } from '../../../../../components/ui/Panel'
import { hasOpenSuspense } from '../ledgerChecks'
import { SuspenseAgingTable } from './SuspenseAgingTable'

const TITLE = 'Suspense by age'
const NOTHING_IN_SUSPENSE = 'Nothing in suspense: every failed or returned payment has been resolved.'

/** Open suspense per rail, by how long the money has sat there. Each rail is in its own currency. */
export function SuspenseAgingPanel({ result }: { result: SectionResult<SuspenseAgingResponse> }) {
  const content =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : hasOpenSuspense(result.value) ? (
      <SuspenseAgingTable aging={result.value} />
    ) : (
      <EmptyState message={NOTHING_IN_SUSPENSE} />
    )

  return <Panel title={TITLE}>{content}</Panel>
}
