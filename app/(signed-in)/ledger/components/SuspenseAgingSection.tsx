import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall } from '../../../api-client/settleCall'
import { SuspenseAgingPanel } from './checks/suspense-aging-panel/SuspenseAgingPanel'

/** Loads each rail's open suspense by age. */
export async function SuspenseAgingSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getSuspenseAging())

  return <SuspenseAgingPanel result={result} />
}
