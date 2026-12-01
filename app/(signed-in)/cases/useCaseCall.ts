'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useRef } from 'react'

import { describeError } from '../../api-client/ApiError'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../api-client/idempotencyKeys'
import {
  IDLE_REVIEW_DECISION,
  reviewDecisionReducer,
  type ReviewDecisionState,
  ReviewDecisionEventType,
} from './reviewDecisionState'

import type { CaseDetail } from '../../../contract/api'

/** One change to send: what identifies its content, and the call that sends it with an idempotency key. */
interface CaseChange {
  readonly fingerprint: string
  readonly send: (idempotencyKey: string) => Promise<CaseDetail>
}

/** State of one change to a case, whether it is on its way, and the action that sends it. */
export interface CaseCall {
  readonly state: ReviewDecisionState
  /** True from sending until the page shows the result. */
  readonly pending: boolean
  /**
   * Sends a change. Call it from a form action or inside `startTransition`. `fingerprint` identifies the request
   * content: an identical retry after a network failure reuses its idempotency key, any other request gets a new
   * one (`idempotencyKeys.ts`).
   */
  readonly run: (fingerprint: string, send: (idempotencyKey: string) => Promise<CaseDetail>) => void
}

/**
 * Sends a change to a case (decision, edited proposal or customer reply) with a safe idempotency key, and
 * refreshes the page's server data when it succeeds so the case shows its new state.
 * @returns the state, the pending flag and the action
 */
export function useCaseCall(): CaseCall {
  const router = useRouter()
  const attempt = useRef<DecisionAttempt | null>(null)

  const [state, dispatch, pending] = useActionState(
    async (previous: ReviewDecisionState, change: CaseChange): Promise<ReviewDecisionState> => {
      const current = nextAttempt(attempt.current, change.fingerprint, () => crypto.randomUUID())

      attempt.current = current

      try {
        const detail = await change.send(current.key)

        router.refresh()

        return reviewDecisionReducer(previous, { type: ReviewDecisionEventType.Succeeded, detail })
      } catch (error) {
        attempt.current = afterFailure(current, error)

        return reviewDecisionReducer(previous, { type: ReviewDecisionEventType.Failed, message: describeError(error) })
      }
    },
    IDLE_REVIEW_DECISION,
  )

  return { state, pending, run: (fingerprint, send) => dispatch({ fingerprint, send }) }
}
