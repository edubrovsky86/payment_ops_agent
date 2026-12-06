import { cn } from '../ui/class-names'
import { SURFACE_CLASS } from '../ui/panel'

/** Shown when a list has no rows. */
export function EmptyState({ message }: { message: string }) {
  return <p className={cn(SURFACE_CLASS, 'text-sm text-muted')}>{message}</p>
}
