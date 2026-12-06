import type { ComponentProps } from 'react'

import { cn } from './class-names'

/** Props of `AlertRegion`: the native div props. The role is always `alert`. */
type AlertRegionProps = Omit<ComponentProps<'div'>, 'role'>

/**
 * Where an error message appears after an action. It is always mounted, so a screen reader announces the text when it
 * appears, and takes no room while it is empty. Render it with no children (or an empty string) when there is no
 * message.
 */
export function AlertRegion({ className, ...native }: AlertRegionProps) {
  return <div {...native} role="alert" className={cn('empty:absolute', className)} />
}
