import type { SectionResult } from '../../../../../api-client/settleCall'
import { SectionResultType } from '../../../../../api-client/settleCall'
import { EmptyState } from '../../../../../components/states/EmptyState'
import { ErrorState } from '../../../../../components/states/ErrorState'
import { Panel } from '../../../../../components/ui/Panel'
import { hasOpenSuspense } from '../ledgerChecks'
import { SuspenseAgingTable } from './SuspenseAgingTable'

import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledgerApi.types'

/** Open suspense per rail, by how long the money has sat there. Each rail is in its own currency. */
export function SuspenseAgingPanel({ result }: { result: SectionResult<SuspenseAgingResponse> }) {
  return (
    <Panel title="Suspense by age">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : hasOpenSuspense(result.value) ? (
        <SuspenseAgingTable aging={result.value} />
      ) : (
        <EmptyState message="Nothing in suspense: every failed or returned payment has been resolved." />
      )}
    </Panel>
  )
}
