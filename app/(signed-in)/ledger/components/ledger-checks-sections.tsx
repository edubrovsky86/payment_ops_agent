import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall } from '../../../api-client/settle-call'
import { ReconciliationPanel } from './checks/reconciliation-panel'
import { SuspenseAgingPanel } from './checks/suspense-aging-panel'

/** Loads each rail's open suspense by age. */
export async function SuspenseAgingSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getSuspenseAging())

  return <SuspenseAgingPanel result={result} />
}

/** Loads the settlement reconciliation check. */
export async function ReconciliationSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getReconciliation())

  return <ReconciliationPanel result={result} />
}
