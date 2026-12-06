import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall } from '../../../api-client/settleCall'
import { ReconciliationPanel } from './checks/reconciliation-panel/ReconciliationPanel'

/** Loads the settlement reconciliation check. */
export async function ReconciliationSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReconciliation())

  return <ReconciliationPanel result={result} />
}
