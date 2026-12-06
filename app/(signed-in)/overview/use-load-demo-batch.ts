'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'

import { useApiClient } from '../../api-client/use-api-client'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../api-client/idempotency-keys'
import { demoBatchFailure, IDLE_DEMO_BATCH, type DemoBatchOutcome, DemoBatchOutcomeType } from './demo-batch-outcome'

/** State and action of the "Load demo batch" button. */
export interface LoadDemoBatch {
  readonly outcome: DemoBatchOutcome
  readonly isLoading: boolean
  readonly load: () => void
  /** True while a request is running and for `COOLDOWN_AFTER_LOAD_MS` after a success. */
  readonly disabled: boolean
}

/** The rails answer a few seconds after the payments are created, so the page refreshes a while to show the cases. */
const REFRESH_INTERVAL_MS = 3_000
const REFRESH_COUNT = 10
/** The button stays disabled this long after a success: the rails need a few seconds before the server's own guard sees the new cases. */
const COOLDOWN_AFTER_LOAD_MS = 5_000

/**
 * Loads the demo batch. A retry after a failure that may not have reached the server sends the same batch id, so
 * the payments are created once. After a success the page refreshes for a while so the new cases show up.
 * @returns the outcome, whether a request is running, and the load action
 */
export function useLoadDemoBatch(): LoadDemoBatch {
  const client = useApiClient()
  const router = useRouter()
  const [outcome, setOutcome] = useState<DemoBatchOutcome>(IDLE_DEMO_BATCH)
  const [isLoading, startTransition] = useTransition()
  const attempt = useRef<DecisionAttempt | null>(null)
  const [coolingDown, setCoolingDown] = useState(false)

  useEffect(() => {
    if (outcome.type !== DemoBatchOutcomeType.Loaded) return
    let refreshes = 0

    const timer = setInterval(() => {
      refreshes += 1
      router.refresh()
      if (refreshes >= REFRESH_COUNT) clearInterval(timer)
    }, REFRESH_INTERVAL_MS)

    return () => clearInterval(timer)
  }, [outcome.type, router])

  useEffect(() => {
    if (!coolingDown) return
    const timer = setTimeout(() => setCoolingDown(false), COOLDOWN_AFTER_LOAD_MS)

    return () => clearTimeout(timer)
  }, [coolingDown])

  const load = (): void => {
    const current = nextAttempt(attempt.current, '', () => crypto.randomUUID())

    attempt.current = current
    // The last message goes at once, not when the request ends.
    setOutcome(IDLE_DEMO_BATCH)
    startTransition(async () => {
      try {
        const result = await client.loadDemoBatch({ batchId: current.key })

        attempt.current = null
        startTransition(() => {
          setOutcome({ type: DemoBatchOutcomeType.Loaded, result })
          setCoolingDown(true)
          router.refresh()
        })
      } catch (error) {
        attempt.current = afterFailure(current, error)
        startTransition(() => setOutcome(demoBatchFailure(error)))
      }
    })
  }

  return { outcome, isLoading, load, disabled: isLoading || coolingDown }
}
