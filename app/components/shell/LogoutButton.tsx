'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { describeError } from '../../apiClient/failedCall'
import { useApiClient } from '../../apiClient/useApiClient'
import { AlertRegion } from '../ui/AlertRegion'
import { Button } from '../ui/Button'

const SIGN_OUT = 'Sign out'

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
  const alert = error ?? ''

  return (
    <>
      <Button type="button" onClick={signOut}>
        {SIGN_OUT}
      </Button>
      <AlertRegion>{alert}</AlertRegion>
    </>
  )
}
