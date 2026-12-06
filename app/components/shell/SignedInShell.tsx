import { Suspense, type ReactNode } from 'react'

import { AppShell } from './AppShell'
import { CurrentSessionBar } from './CurrentSessionBar'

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
