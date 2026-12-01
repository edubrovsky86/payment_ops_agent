import type { ReactNode } from 'react'

import type { Session } from '../../contract/auth/session'
import { LogoutButton } from './LogoutButton'
import { NavBar } from './NavBar'
import { RoleBadge } from './RoleBadge'

/** Props of `AppShell`. `sessionBar` is the part of the top bar that needs the session. */
interface AppShellProps {
  readonly sessionBar: ReactNode
  readonly children: ReactNode
}

/**
 * The frame of every signed-in screen: the top bar, then the content. The session part of the top bar comes in as
 * `sessionBar` (in the app, `CurrentSessionBar` behind its own `Suspense`), so the frame renders without waiting.
 */
export function AppShell({ sessionBar, children }: AppShellProps) {
  return (
    <div className="min-h-dvh">
      <header className="flex flex-wrap items-center gap-6 border-b border-border bg-surface px-6 py-3">
        <strong className="text-lg">Payment Ops Agent</strong>
        {sessionBar}
      </header>
      <main className="mx-auto box-content flex max-w-content flex-col gap-4 p-6">{children}</main>
    </div>
  )
}

/** The top bar's session part: navigation for the role, then who is signed in and sign out. */
export function SessionBar({ session }: { session: Session }) {
  return (
    <>
      <NavBar role={session.role} />
      <div className="ms-auto flex items-center gap-2">
        {session.displayName} <RoleBadge role={session.role} />
        <LogoutButton />
      </div>
    </>
  )
}
