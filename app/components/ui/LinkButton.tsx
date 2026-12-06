'use client'

import Link from 'next/link'
import { cn } from './classNames'
import type { ButtonVariant } from './Button'
import { BUTTON_VARIANT_CLASS } from './Button'

import type { ComponentProps } from 'react'

/** Props of `LinkButton`: a Next link's props, with the look of a `Button` variant. */
type LinkButtonProps = ComponentProps<typeof Link> & { readonly variant?: ButtonVariant }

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
