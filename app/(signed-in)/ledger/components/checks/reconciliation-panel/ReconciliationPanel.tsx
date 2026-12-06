import { SectionResultType, type SectionResult } from '../../../../../api-client/settleCall'
import type { ReconciliationResponse } from '../../../../../../contract/api/ledgerApi.types'
import { EmptyState } from '../../../../../components/states/EmptyState'
import { ErrorState } from '../../../../../components/states/ErrorState'
import { Panel } from '../../../../../components/ui/Panel'
import { ReconciliationTable } from './ReconciliationTable'

const TITLE = 'Settlement reconciliation'
const NO_RAILS = 'No rails to reconcile.'

/**
 * Each rail's holds, settlement and suspense balances against the payments that should account for them. A
 * difference is the ledger balance minus the payments; zero means reconciled.
 */
export function ReconciliationPanel({ result }: { result: SectionResult<ReconciliationResponse> }) {
  const content =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : result.value.rails.length === 0 ? (
      <EmptyState message={NO_RAILS} />
    ) : (
      <ReconciliationTable reconciliation={result.value} />
    )

  return <Panel title={TITLE}>{content}</Panel>
}
