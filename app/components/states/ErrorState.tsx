import { Button } from '../ui/Button'
import { cn } from '../ui/classNames'
import { SURFACE_CLASS } from '../ui/Panel'

/**
 * Props of `ErrorState`. `onRetry` adds a retry button. `role="alert"` announces a section that failed to load; leave
 * it out when the state renders inside an `AlertRegion`, which announces it already.
 */
interface ErrorStateProps {
  readonly message: string
  readonly onRetry?: () => void
  readonly role?: 'alert'
}

const RETRY = 'Try again'

/** Shown when a section failed to load or an action failed. */
export function ErrorState({ message, onRetry, role }: ErrorStateProps) {
  const retryButton = onRetry ? (
    <Button type="button" variant="primary" onClick={onRetry}>
      {RETRY}
    </Button>
  ) : null

  return (
    <div role={role} className={cn(SURFACE_CLASS, 'flex flex-col items-start gap-3 border-danger text-danger-fg')}>
      <p>{message}</p>
      {retryButton}
    </div>
  )
}
