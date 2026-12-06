import { cn } from '../ui/class-names'
import { SURFACE_CLASS } from '../ui/panel'

/** Shown while a section waits for its data. Announced politely to assistive technology. */
export function LoadingState({ label }: { label: string }) {
  return (
    <p role="status" className={cn(SURFACE_CLASS, 'text-sm text-muted')}>
      {label}…
    </p>
  )
}
