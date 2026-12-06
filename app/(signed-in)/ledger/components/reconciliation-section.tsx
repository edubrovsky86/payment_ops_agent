import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall } from '../../../api-client/settle-call'
import { ReconciliationPanel } from './checks/reconciliation-panel/reconciliation-panel'

/** Loads the settlement reconciliation check. */
export async function ReconciliationSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReconciliation())

  return <ReconciliationPanel result={result} />
}
