import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall } from '../../../api-client/settle-call'
import { SuspenseAgingPanel } from './checks/suspense-aging-panel/suspense-aging-panel'

/** Loads each rail's open suspense by age. */
export async function SuspenseAgingSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getSuspenseAging())

  return <SuspenseAgingPanel result={result} />
}
