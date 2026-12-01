'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useReducer, useRef } from 'react'

import { describeError } from '../../api-client/ApiError'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../api-client/idempotencyKeys'
import {
  IDLE_REVIEW_DECISION,
  reviewDecisionReducer,
  type ReviewDecisionState,
  ReviewDecisionEventType,
} from './reviewDecisionState'

import type { CaseDetail } from '../../../contract/api'

/** State of one change to a case, and the action that sends it. */
export interface CaseCall {
  readonly state: ReviewDecisionState
  /**
   * Sends a change. `fingerprint` identifies the request content: an identical retry after a network failure
   * reuses its idempotency key, any other request gets a new one (`idempotencyKeys.ts`).
   */
  readonly run: (fingerprint: string, send: (idempotencyKey: string) => Promise<CaseDetail>) => void
}

/**
 * Sends a change to a case (decision, edited proposal or customer reply) with a safe idempotency key, and
 * refreshes the page's server data when it succeeds so the case shows its new state.
 * @returns the state and the action
 */
export function useCaseCall(): CaseCall {
  const router = useRouter()
  const [state, dispatch] = useReducer(reviewDecisionReducer, IDLE_REVIEW_DECISION)
  const attempt = useRef<DecisionAttempt | null>(null)

  const run = useCallback(
    (fingerprint: string, send: (idempotencyKey: string) => Promise<CaseDetail>): void => {
      const current = nextAttempt(attempt.current, fingerprint, () => crypto.randomUUID())

      attempt.current = current
      dispatch({ type: ReviewDecisionEventType.Submitted })

      send(current.key)
        .then((detail) => {
          dispatch({ type: ReviewDecisionEventType.Succeeded, detail })
          router.refresh()
        })
        .catch((error: unknown) => {
          attempt.current = afterFailure(current, error)
          dispatch({ type: ReviewDecisionEventType.Failed, message: describeError(error) })
        })
    },
    [router],
  )

  return { state, run }
}
