'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { describeError } from '../../api-client/failedCall'
import { useApiClient } from '../../api-client/useApiClient'
import { AlertRegion } from '../ui/AlertRegion'
import { Button } from '../ui/Button'

/** Ends the mock session and returns to the login page. */
export function LogoutButton() {
  const client = useApiClient()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)

  const signOut = (): void => {
    client
      .logout()
      .then(() => {
        router.push('/login')
        router.refresh()
      })
      .catch((failure: unknown) => setError(describeError(failure)))
  }

  return (
    <>
      <Button type="button" onClick={signOut}>
        Sign out
      </Button>
      <AlertRegion>{error ?? ''}</AlertRegion>
    </>
  )
}
