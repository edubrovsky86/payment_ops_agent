'use client'

import { useCallback } from 'react'

import type { CaseId } from '../../../contract/ids/entityIds'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import type { ReviewDecisionState } from './reviewDecisionState'

/** State and actions of the approve and reject controls of one case. */
export interface ReviewDecision {
  readonly state: ReviewDecisionState
  readonly approve: () => void
  readonly reject: (note: string) => void
}

/**
 * Sends the reviewer's decision for a case.
 * @param caseId - the case under review
 * @returns the decision state and the two actions
 */
export function useReviewDecision(caseId: CaseId): ReviewDecision {
  const client = useApiClient()
  const { state, run } = useCaseCall()

  const approve = useCallback((): void => {
    run('approve', (idempotencyKey) => client.approveCase(caseId, { idempotencyKey }))
  }, [client, caseId, run])

  const reject = useCallback(
    (note: string): void => {
      run(`reject:${note}`, (idempotencyKey) => client.rejectCase(caseId, { idempotencyKey, note }))
    },
    [client, caseId, run],
  )

  return { state, approve, reject }
}
