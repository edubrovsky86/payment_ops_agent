'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'

import type { ReactElement, ReactNode } from 'react'

/**
 * Props of `Dialog`. `trigger` is the element that opens it, usually a `Button`. Pass `open` and `onOpenChange` to
 * close it from inside (after a save); without them it opens and closes on its own.
 */
interface DialogProps {
  readonly title: string
  readonly trigger: ReactElement
  readonly children: ReactNode
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
}

const CLOSE = 'Close'

/**
 * A modal dialog (Radix UI): focus moves in and is trapped while it is open, Escape or the Close button closes it,
 * and focus goes back to the trigger. The content scrolls when it is taller than the screen.
 */
export function Dialog({ title, trigger, children, open, onOpenChange }: DialogProps) {
  // Controlled only when the caller passes `open`; Radix takes no `undefined` for it.
  const rootProps = { ...(open === undefined ? {} : { open }), ...(onOpenChange ? { onOpenChange } : {}) }

  return (
    <DialogPrimitive.Root {...rootProps}>
      <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 bg-fg/40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-4 m-auto flex h-fit max-w-xl flex-col gap-4 overflow-y-auto rounded-md border border-border bg-surface p-6 text-fg"
        >
          <div className="flex items-start justify-between gap-4">
            <DialogPrimitive.Title className="text-lg font-bold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="cursor-pointer rounded-sm border border-border px-3 py-1 text-sm">
              {CLOSE}
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
