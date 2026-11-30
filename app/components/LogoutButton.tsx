'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { describeError } from '../api-client/ApiError'
import { useApiClient } from '../api-client/useApiClient'
import styles from './LogoutButton.module.css'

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
      <button type="button" className={styles.button} onClick={signOut}>
        Sign out
      </button>
      {error ? <span role="alert">{error}</span> : null}
    </>
  )
}
