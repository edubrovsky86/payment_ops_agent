import type { ComponentProps } from 'react'

import { cn } from './class-names'

/** Props of `StatusRegion`: the native paragraph props. The role is always `status`. */
type StatusRegionProps = Omit<ComponentProps<'p'>, 'role'>

/**
 * Where progress and results of an action appear ("Sending decision…", "Decision recorded"). It is always mounted, so
 * a screen reader announces the text politely when it changes, and takes no room while it is empty. An error goes to
 * `AlertRegion` instead.
 */
export function StatusRegion({ className, ...native }: StatusRegionProps) {
  return <p {...native} role="status" className={cn('empty:absolute', className)} />
}
