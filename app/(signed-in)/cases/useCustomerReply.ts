'use client'

import { useCallback } from 'react'

import type { CaseId } from '../../../contract/ids/entityIds'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import type { ReviewDecisionState } from './reviewDecisionState'

/** State and action of the customer reply form of one case. */
export interface CustomerReply {
  readonly state: ReviewDecisionState
  readonly send: (text: string) => void
}

/**
 * Sends the customer's answer to a request for information.
 * @param caseId - the case waiting for the customer
 * @returns the state and the send action
 */
export function useCustomerReply(caseId: CaseId): CustomerReply {
  const client = useApiClient()
  const { state, run } = useCaseCall()

  const send = useCallback(
    (text: string): void => {
      run(text, (idempotencyKey) => client.replyToCase(caseId, { idempotencyKey, text }))
    },
    [client, caseId, run],
  )

  return { state, send }
}
