import type { ReactNode } from 'react'

import { Toaster } from '../ui/Toaster'

const PRODUCT_NAME = 'Payment Ops Agent'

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
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border bg-surface px-4 py-3 md:px-6">
        <strong className="text-lg">{PRODUCT_NAME}</strong>
        {sessionBar}
      </header>
      <main className="mx-auto box-content flex max-w-content flex-col gap-4 p-4 md:p-6">{children}</main>
      <Toaster />
    </div>
  )
}
