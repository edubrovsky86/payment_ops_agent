'use client'

import { ErrorState } from './components/ErrorState'

/** Route error boundary: any page whose data failed to load ends here. */
export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState message="Something went wrong while loading this page." onRetry={reset} />
}
