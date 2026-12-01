import { Button } from './ui/Button'

/** Shown when a section failed to load. Announced to assistive technology. `onRetry` adds a retry button. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-md border border-danger bg-surface p-4 text-danger-fg">
      <p>{message}</p>
      {onRetry ? (
        <Button type="button" variant="primary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}
