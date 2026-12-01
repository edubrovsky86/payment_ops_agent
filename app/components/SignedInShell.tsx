import { cache, Suspense, type ReactNode } from 'react'

import type { Session } from '../../contract/auth/session'
import { getServerApiClient } from '../api-client/serverApiClient'
import { AppShell, SessionBar } from './AppShell'

/** The signed-in session, fetched once per request however many Server Components ask for it. */
export const getCurrentSession = cache(async (): Promise<Session> => (await getServerApiClient()).getSession())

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
