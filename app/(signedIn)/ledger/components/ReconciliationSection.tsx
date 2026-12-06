import { getServerApiClient } from '../../../apiClient/serverApiClient'
import { settleCall } from '../../../apiClient/settleCall'
import { ReconciliationPanel } from './checks/reconciliationPanel/ReconciliationPanel'

/** Loads the settlement reconciliation check. */
export async function ReconciliationSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReconciliation())

  return <ReconciliationPanel result={result} />
}
