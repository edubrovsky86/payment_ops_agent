'use client'

import Link from 'next/link'

import type { ComponentProps, MouseEvent } from 'react'

import { cn } from './class-names'

/** What the button does in its form: run its own handler, or submit the form. */
type ButtonType = 'button' | 'submit'

/** Look of a button: the main action, the confirmation of a destructive one (a final Reject), or a plain one. */
const BUTTON_VARIANT_CLASS = {
  plain: 'border-border bg-surface text-fg',
  primary: 'border-accent bg-accent text-accent-fg',
  danger: 'border-danger bg-danger text-danger-on',
} as const

/** A variant of `Button`. */
export type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASS

/** Props of `Button`: the native button props, with `type` required. */
type ButtonProps = Omit<ComponentProps<'button'>, 'type'> & {
  readonly type: ButtonType
  readonly variant?: ButtonVariant
}

/** Props of `LinkButton`: a Next link's props, with the look of a `Button` variant. */
type LinkButtonProps = ComponentProps<typeof Link> & { readonly variant?: ButtonVariant }

/**
 * A real button, reachable and operable by keyboard. Its type is always explicit.
 *
 * `disabled` renders `aria-disabled` instead of the native attribute and ignores clicks and form submission. The
 * button stays in the tab order, so a keyboard or screen-reader user still reaches it and hears why it can't be used
 * (point `aria-describedby` at the reason), and focus doesn't drop to the page while a request it started runs.
 */
export function Button({ type, variant = 'plain', disabled = false, onClick, className, ...native }: ButtonProps) {
  const click = (event: MouseEvent<HTMLButtonElement>): void => {
    // Stops the click and, for a submit button, the form submission it would start.
    if (disabled) return event.preventDefault()
    onClick?.(event)
  }

  return (
    <button
      {...native}
      type={type}
      aria-disabled={disabled || undefined}
      onClick={click}
      className={cn(
        'cursor-pointer rounded-sm border px-4 py-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
        BUTTON_VARIANT_CLASS[variant],
        className,
      )}
    />
  )
}

/**
 * A link that looks like a button, for an action that goes to another page ("Review cases"). It stays a link, so it
 * opens in a new tab, shows its address and is announced as a link.
 */
export function LinkButton({ variant = 'plain', className, ...native }: LinkButtonProps) {
  return (
    <Link
      {...native}
      className={cn('inline-block rounded-sm border px-4 py-2 no-underline', BUTTON_VARIANT_CLASS[variant], className)}
    />
  )
}
