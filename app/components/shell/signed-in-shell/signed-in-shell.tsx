import type { ReactNode } from 'react'
import { Suspense } from 'react'
import { AppShell } from '../app-shell'
import { CurrentSessionBar } from './current-session-bar'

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
