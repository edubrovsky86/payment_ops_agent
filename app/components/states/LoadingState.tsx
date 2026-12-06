import { cn } from '../ui/classNames'
import { SURFACE_CLASS } from '../ui/Panel'

/** Shown while a section waits for its data. Announced politely to assistive technology. */
export function LoadingState({ label }: { label: string }) {
  const text = `${label}…`

  return (
    <p role="status" className={cn(SURFACE_CLASS, 'text-sm text-muted')}>
      {text}
    </p>
  )
}
