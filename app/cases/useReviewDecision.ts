'use client'

import { useCallback, useReducer, useState } from 'react'

import { describeError } from '../api-client/ApiError'
import { useApiClient } from '../api-client/useApiClient'
import type { CaseDetail, CaseId } from '../../src/types'
import { IDLE_REVIEW_DECISION, reviewDecisionReducer, type ReviewDecisionState } from './reviewDecisionState'

/** State and actions of the approve and reject controls of one case. */
export interface ReviewDecision {
  readonly state: ReviewDecisionState
  readonly approve: () => void
  readonly reject: (note: string) => void
}

/**
 * Sends the reviewer's decision for a case. Each decision keeps one idempotency key for the life of the
 * component, so a retry after a network failure cannot decide twice.
 * @param caseId - the case under review
 * @returns the decision state and the two actions
 */
export function useReviewDecision(caseId: CaseId): ReviewDecision {
  const client = useApiClient()
  const [state, dispatch] = useReducer(reviewDecisionReducer, IDLE_REVIEW_DECISION)
  const [approveKey] = useState(() => crypto.randomUUID())
  const [rejectKey] = useState(() => crypto.randomUUID())

  const submit = useCallback(async (send: () => Promise<CaseDetail>): Promise<void> => {
    dispatch({ type: 'submitted' })
    try {
      dispatch({ type: 'succeeded', detail: await send() })
    } catch (error) {
      dispatch({ type: 'failed', message: describeError(error) })
    }
  }, [])

  const approve = useCallback((): void => {
    void submit(() => client.approveCase(caseId, { idempotencyKey: approveKey }))
  }, [client, caseId, approveKey, submit])

  const reject = useCallback(
    (note: string): void => {
      void submit(() => client.rejectCase(caseId, { idempotencyKey: rejectKey, note }))
    },
    [client, caseId, rejectKey, submit],
  )

  return { state, approve, reject }
}
