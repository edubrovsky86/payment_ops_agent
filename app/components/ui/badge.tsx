import type { ComponentProps } from 'react'

import { cn } from './class-names'

/**
 * The colour of a badge. The filled tones carry a status; `outline` is a plain label (the signed-in role). The text
 * carries the meaning and the colour only reinforces it.
 */
const BADGE_TONE_CLASS = {
  neutral: 'bg-neutral-subtle font-semibold text-neutral-fg',
  info: 'bg-info-subtle font-semibold text-info-fg',
  success: 'bg-success-subtle font-semibold text-success-fg',
  warning: 'bg-warning-subtle font-semibold text-warning-fg',
  attention: 'bg-attention-subtle font-semibold text-attention-fg',
  danger: 'bg-danger-subtle font-semibold text-danger-fg',
  outline: 'border border-border',
} as const

/** A tone of `Badge`. */
export type BadgeTone = keyof typeof BADGE_TONE_CLASS

/** Props of `Badge`: the native span props, plus its tone. */
type BadgeProps = ComponentProps<'span'> & { readonly tone: BadgeTone }

/** A short label in a pill: a status, a verdict or a role. */
export function Badge({ tone, className, ...native }: BadgeProps) {
  return (
    <span
      {...native}
      className={cn('inline-block rounded-full px-3 py-1 text-sm whitespace-nowrap', BADGE_TONE_CLASS[tone], className)}
    />
  )
}
