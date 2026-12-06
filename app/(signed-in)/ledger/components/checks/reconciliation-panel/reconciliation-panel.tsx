import type { SectionResult } from '../../../../../api-client/settle-call'
import { SectionResultType } from '../../../../../api-client/settle-call'
import { EmptyState } from '../../../../../components/states/empty-state'
import { ErrorState } from '../../../../../components/states/error-state'
import { Panel } from '../../../../../components/ui/panel'
import { ReconciliationTable } from './reconciliation-table'

import type { ReconciliationResponse } from '../../../../../../contract/api/ledger-api.types'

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
