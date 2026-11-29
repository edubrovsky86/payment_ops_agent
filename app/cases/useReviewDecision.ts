'use client'

import { useCallback, useReducer, useRef } from 'react'

import { describeError } from '../api-client/ApiError'
import { useApiClient } from '../api-client/useApiClient'
import type { CaseDetail, CaseId } from '../../src/types'
import { afterFailure, nextAttempt, type DecisionAttempt } from './idempotencyKeys'
import { IDLE_REVIEW_DECISION, reviewDecisionReducer, type ReviewDecisionState } from './reviewDecisionState'

type DecisionKind = 'approve' | 'reject'

/** State and actions of the approve and reject controls of one case. */
export interface ReviewDecision {
  readonly state: ReviewDecisionState
  readonly approve: () => void
  readonly reject: (note: string) => void
}

/**
 * Sends the reviewer's decision for a case. A retry of an identical request after a network failure
 * reuses its idempotency key, so it cannot decide twice. Any other attempt gets a new key (`idempotencyKeys.ts`).
 * @param caseId - the case under review
 * @returns the decision state and the two actions
 */
export function useReviewDecision(caseId: CaseId): ReviewDecision {
  const client = useApiClient()
  const [state, dispatch] = useReducer(reviewDecisionReducer, IDLE_REVIEW_DECISION)
  const attempts = useRef<Record<DecisionKind, DecisionAttempt | null>>({ approve: null, reject: null })

  const submit = useCallback(
    async (kind: DecisionKind, fingerprint: string, send: (key: string) => Promise<CaseDetail>): Promise<void> => {
      const attempt = nextAttempt(attempts.current[kind], fingerprint, () => crypto.randomUUID())
      attempts.current[kind] = attempt
      dispatch({ type: 'submitted' })
      try {
        dispatch({ type: 'succeeded', detail: await send(attempt.key) })
      } catch (error) {
        attempts.current[kind] = afterFailure(attempt, error)
        dispatch({ type: 'failed', message: describeError(error) })
      }
    },
    [],
  )

  const approve = useCallback((): void => {
    void submit('approve', '', (idempotencyKey) => client.approveCase(caseId, { idempotencyKey }))
  }, [client, caseId, submit])

  const reject = useCallback(
    (note: string): void => {
      void submit('reject', note, (idempotencyKey) => client.rejectCase(caseId, { idempotencyKey, note }))
    },
    [client, caseId, submit],
  )

  return { state, approve, reject }
}
