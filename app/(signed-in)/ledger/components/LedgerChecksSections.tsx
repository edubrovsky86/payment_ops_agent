import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall } from '../../../api-client/settleCall'
import { ReconciliationPanel } from './ReconciliationPanel'
import { SuspenseAgingPanel } from './SuspenseAgingPanel'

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
