import { getServerApiClient } from '../../../apiClient/serverApiClient'
import { settleCall } from '../../../apiClient/settleCall'
import { SuspenseAgingPanel } from './checks/suspenseAgingPanel/SuspenseAgingPanel'

/** Loads each rail's open suspense by age. */
export async function SuspenseAgingSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getSuspenseAging())

  return <SuspenseAgingPanel result={result} />
}
