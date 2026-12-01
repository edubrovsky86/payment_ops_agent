'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'

import { ApiError, describeError } from '../../api-client/ApiError'
import { useApiClient } from '../../api-client/useApiClient'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../api-client/idempotencyKeys'
import {
  demoBatchReducer,
  IDLE_DEMO_BATCH,
  type DemoBatchState,
  DemoBatchEventType,
  DemoBatchStateType,
} from './demoBatchState'

/** The guard answers 409 while too many cases are `new` or `processing`. */
const STATUS_CONFLICT = 409
/** The rails answer a few seconds after the payments are created, so the page refreshes a while to show the cases. */
const REFRESH_INTERVAL_MS = 3_000
const REFRESH_COUNT = 10
/** The button stays disabled this long after a success: the rails need a few seconds before the server's own guard sees the new cases. */
const COOLDOWN_AFTER_LOAD_MS = 5_000

/** State and action of the "Load demo batch" button. */
export interface LoadDemoBatch {
  readonly state: DemoBatchState
  readonly load: () => void
  /** True while a request is running and for `COOLDOWN_AFTER_LOAD_MS` after a success. */
  readonly disabled: boolean
}

/**
 * Loads the demo batch. A retry after a failure that may not have reached the server sends the same batch id, so
 * the payments are created once. After a success the page refreshes for a while so the new cases show up.
 * @returns the state and the load action
 */
export function useLoadDemoBatch(): LoadDemoBatch {
  const client = useApiClient()
  const router = useRouter()
  const [state, dispatch] = useReducer(demoBatchReducer, IDLE_DEMO_BATCH)
  const attempt = useRef<DecisionAttempt | null>(null)
  const [coolingDown, setCoolingDown] = useState(false)

  useEffect(() => {
    if (state.type !== DemoBatchStateType.Loaded) return
    let refreshes = 0

    const timer = setInterval(() => {
      refreshes += 1
      router.refresh()
      if (refreshes >= REFRESH_COUNT) clearInterval(timer)
    }, REFRESH_INTERVAL_MS)

    return () => clearInterval(timer)
  }, [state.type, router])

  useEffect(() => {
    if (!coolingDown) return
    const timer = setTimeout(() => setCoolingDown(false), COOLDOWN_AFTER_LOAD_MS)

    return () => clearTimeout(timer)
  }, [coolingDown])

  const load = useCallback((): void => {
    const current = nextAttempt(attempt.current, '', () => crypto.randomUUID())

    attempt.current = current
    dispatch({ type: DemoBatchEventType.Started })

    client
      .loadDemoBatch({ batchId: current.key })
      .then((result) => {
        attempt.current = null
        dispatch({ type: DemoBatchEventType.Succeeded, result })
        setCoolingDown(true)
        router.refresh()
      })
      .catch((error: unknown) => {
        attempt.current = afterFailure(current, error)
        const message = describeError(error)

        dispatch(
          error instanceof ApiError && error.status === STATUS_CONFLICT
            ? { type: DemoBatchEventType.Refused, message }
            : { type: DemoBatchEventType.Failed, message },
        )
      })
  }, [client, router])

  return { state, load, disabled: state.type === DemoBatchStateType.Loading || coolingDown }
}
