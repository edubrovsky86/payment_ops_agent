import type { SectionResult } from '../../../../../api-client/settleCall'
import { SectionResultType } from '../../../../../api-client/settleCall'
import { EmptyState } from '../../../../../components/states/EmptyState'
import { ErrorState } from '../../../../../components/states/ErrorState'
import { Panel } from '../../../../../components/ui/Panel'
import { ReconciliationTable } from './ReconciliationTable'

import type { ReconciliationResponse } from '../../../../../../contract/api/ledgerApi.types'

/**
 * Each rail's holds, settlement and suspense balances against the payments that should account for them. A
 * difference is the ledger balance minus the payments; zero means reconciled.
 */
export function ReconciliationPanel({ result }: { result: SectionResult<ReconciliationResponse> }) {
  return (
    <Panel title="Settlement reconciliation">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.rails.length === 0 ? (
        <EmptyState message="No rails to reconcile." />
      ) : (
        <ReconciliationTable reconciliation={result.value} />
      )}
    </Panel>
  )
}
