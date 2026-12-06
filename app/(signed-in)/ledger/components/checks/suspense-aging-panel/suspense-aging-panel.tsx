import type { SectionResult } from '../../../../../api-client/settle-call'
import { SectionResultType } from '../../../../../api-client/settle-call'
import { EmptyState } from '../../../../../components/states/empty-state'
import { ErrorState } from '../../../../../components/states/error-state'
import { Panel } from '../../../../../components/ui/panel'
import { hasOpenSuspense } from '../ledger-checks'
import { SuspenseAgingTable } from './suspense-aging-table'

import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledger-api.types'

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
