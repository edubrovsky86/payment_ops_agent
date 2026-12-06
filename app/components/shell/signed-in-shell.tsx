import { Suspense, type ReactNode } from 'react'

import { getCurrentSession } from '../../api-client/server-api-client'
import { AppShell, SessionBar } from './app-shell'

/** The top bar's session part for the signed-in user. */
async function CurrentSessionBar() {
  return <SessionBar session={await getCurrentSession()} />
}

/**
 * `AppShell` for the signed-in user. The session part of the top bar waits behind its own `Suspense`, so the frame
 * and the page content don't wait for the session.
 */
export function SignedInShell({ children }: { children: ReactNode }) {
  return (
    <AppShell
      sessionBar={
        <Suspense fallback={null}>
          <CurrentSessionBar />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  )
}
