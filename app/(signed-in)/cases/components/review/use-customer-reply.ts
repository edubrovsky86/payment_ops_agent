'use client'

import type { CaseId } from '../../../../../contract/ids/entity-ids.types'
import { useApiClient } from '../../../../api-client/use-api-client'
import { useCaseCall } from '../use-case-call'
import type { CaseChangeState } from '../case-change-state'

/** State and action of the customer reply form of one case. */
export interface CustomerReply {
  readonly state: CaseChangeState
  readonly pending: boolean
  /** Sends the reply. Call it from a form action or inside `startTransition`. */
  readonly send: (text: string) => void
}

/**
 * Sends the customer's answer to a request for information.
 * @param caseId - the case waiting for the customer
 * @returns the state, the pending flag and the send action
 */
export function useCustomerReply(caseId: CaseId): CustomerReply {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()

  const send = (text: string): void => {
    run({
      subject: null,
      fingerprint: text,
      send: (idempotencyKey) => client.replyToCase(caseId, { idempotencyKey, text }),
    })
  }

  return { state, pending, send }
}
