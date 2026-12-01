import { cn } from './ui/classNames'
import { SURFACE_CLASS } from './ui/Panel'

/** Shown when a list has no rows. */
export function EmptyState({ message }: { message: string }) {
  return <p className={cn(SURFACE_CLASS, 'my-3.25 text-sm text-muted')}>{message}</p>
}
