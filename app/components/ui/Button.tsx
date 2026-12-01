import type { ComponentProps } from 'react'

import { cn } from './classNames'

/** What the button does in its form: run its own handler, or submit the form. */
type ButtonType = 'button' | 'submit'

/** Look of a button: the main action, a destructive one, or a plain one. */
const BUTTON_VARIANT_CLASS = {
  plain: 'border-border bg-surface text-fg',
  primary: 'border-accent bg-accent text-accent-fg',
  danger: 'border-danger bg-surface text-danger',
} as const

/** A variant of `Button`. */
export type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASS

/** Props of `Button`: the native button props, with `type` required. */
type ButtonProps = Omit<ComponentProps<'button'>, 'type'> & {
  readonly type: ButtonType
  readonly variant?: ButtonVariant
}

/** A real button, reachable and operable by keyboard. Its type is always explicit. */
export function Button({ type, variant = 'plain', className, ...native }: ButtonProps) {
  return (
    <button
      {...native}
      type={type}
      className={cn(
        'cursor-pointer rounded-sm border px-4 py-2 font-sans text-base leading-normal disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_VARIANT_CLASS[variant],
        className,
      )}
    />
  )
}
