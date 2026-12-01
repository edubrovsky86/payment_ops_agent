'use client'

import type { CaseId } from '../../../contract/ids/entityIds'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import type { ReviewDecisionState } from './reviewDecisionState'

/** State and actions of the approve and reject controls of one case. Call the actions from a form action. */
export interface ReviewDecision {
  readonly state: ReviewDecisionState
  readonly pending: boolean
  readonly approve: () => void
  readonly reject: (note: string) => void
}

/**
 * Sends the reviewer's decision for a case.
 * @param caseId - the case under review
 * @returns the decision state, the pending flag and the two actions
 */
export function useReviewDecision(caseId: CaseId): ReviewDecision {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()

  const approve = (): void => {
    run('approve', (idempotencyKey) => client.approveCase(caseId, { idempotencyKey }))
  }

  const reject = (note: string): void => {
    run(`reject:${note}`, (idempotencyKey) => client.rejectCase(caseId, { idempotencyKey, note }))
  }

  return { state, pending, approve, reject }
}
