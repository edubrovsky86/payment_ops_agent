import { getCurrentSession } from '../../../api-client/server-api-client'
import { SessionBar } from '../session-bar'

/** The top bar's session part for the signed-in user. */
export async function CurrentSessionBar() {
  return <SessionBar session={await getCurrentSession()} />
}
