import { getCurrentSession } from '../../apiClient/serverApiClient'
import { SessionBar } from './SessionBar'

/** The top bar's session part for the signed-in user. */
export async function CurrentSessionBar() {
  const session = await getCurrentSession()

  return <SessionBar session={session} />
}
