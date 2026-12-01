'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { describeError } from '../../../api-client/ApiError'
import { useApiClient } from '../../../api-client/useApiClient'
import { EvalScenario } from '../../../../contract/api'

/** What the run button shows. */
interface RunMockEvalsState {
  readonly running: boolean
  readonly error: string | null
  readonly run: () => void
}

/** Starts a scripted eval run from the browser, then refreshes the page so the new scores show. */
export function useRunMockEvals(): RunMockEvalsState {
  const router = useRouter()
  const client = useApiClient()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [requesting, setRequesting] = useState(false)

  const run = (): void => {
    setError(null)
    setRequesting(true)

    client
      .runEvals({ scenario: EvalScenario.MockCompetent })
      .then(() => startTransition(() => router.refresh()))
      .catch((caught: unknown) => setError(describeError(caught)))
      .finally(() => setRequesting(false))
  }

  return { running: requesting || pending, error, run }
}
