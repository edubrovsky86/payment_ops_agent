import { Suspense, type ReactNode } from 'react'

import { getCurrentSession } from '../../api-client/serverApiClient'
import { AppShell } from './AppShell'
import { SessionBar } from './SessionBar'

/** The top bar's session part for the signed-in user. */
async function CurrentSessionBar() {
  const session = await getCurrentSession()

  return <SessionBar session={session} />
}

/**
 * `AppShell` for the signed-in user. The session part of the top bar waits behind its own `Suspense`, so the frame
 * and the page content don't wait for the session.
 */
export function SignedInShell({ children }: { children: ReactNode }) {
  const sessionBar = (
    <Suspense fallback={null}>
      <CurrentSessionBar />
    </Suspense>
  )

  return <AppShell sessionBar={sessionBar}>{children}</AppShell>
}
