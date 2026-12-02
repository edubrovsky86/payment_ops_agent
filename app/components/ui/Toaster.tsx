'use client'

import { Toaster as SonnerToaster, toast } from 'sonner'

/** How long a confirmation stays on screen. Long enough to read two sentences. */
const TOAST_DURATION_MS = 6_000

/**
 * Where confirmations appear (Sonner), mounted once in the app shell so a message outlives the page refresh that
 * follows a decision. Sonner announces each message to screen readers.
 */
export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      duration={TOAST_DURATION_MS}
      toastOptions={{
        unstyled: true,
        classNames: { toast: 'flex w-full gap-2 rounded-md border-2 border-accent bg-surface p-4 text-fg' },
      }}
    />
  )
}

/**
 * Shows a confirmation, for example after a decision.
 * @param message - what happened, in the words of the button that did it
 */
export function notify(message: string): void {
  toast(message)
}
