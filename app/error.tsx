'use client'

import { useRouter } from 'next/navigation'
import { startTransition } from 'react'

import { ErrorState } from './components/states/ErrorState'

const MESSAGE = 'Something went wrong while loading this page.'

/**
 * Route error boundary: any page whose data failed to load ends here. Retrying refetches the Server Components
 * (`router.refresh`) as well as re-rendering the boundary (`reset`), so a server failure that has passed recovers.
 */
export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter()

  const retry = (): void => {
    startTransition(() => {
      router.refresh()
      reset()
    })
  }

  return <ErrorState role="alert" message={MESSAGE} onRetry={retry} />
}
