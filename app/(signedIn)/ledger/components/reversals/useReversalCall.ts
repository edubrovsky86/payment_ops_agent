'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useRef } from 'react'

import { describeError } from '../../../../apiClient/failedCall'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../../../apiClient/idempotencyKeys'
import { notify } from '../../../../components/ui/Toaster'
import { IDLE_REVERSAL_CALL, ReversalCallStateType, reversalOutcomeText, type ReversalCallState } from './reversalCall'

import type { ReversalRequestView } from '../../../../../contract/api/reversalApi.types'

/** One change to send: what identifies its content, and the call that sends it with an idempotency key. */
export interface ReversalChange {
  readonly fingerprint: string
  readonly send: (idempotencyKey: string) => Promise<ReversalRequestView>
}

/** State of one change to a reversal request, whether it is on its way, and the action that sends it. */
export interface ReversalCall {
  readonly state: ReversalCallState
  readonly pending: boolean
  /** Sends a change. Call it from a form action. An identical retry after a network failure reuses its key. */
  readonly run: (change: ReversalChange) => void
}

/**
 * Sends a reversal request or a decision on one with a safe idempotency key, and refreshes the page's server data
 * when it succeeds, so the ledger shows what the gateway decided. A toast confirms the outcome: a posted or closed
 * request leaves the open list on refresh, taking its form and status region with it.
 */
export function useReversalCall(): ReversalCall {
  const router = useRouter()
  const attempt = useRef<DecisionAttempt | null>(null)

  const [state, run, pending] = useActionState(
    async (_previous: ReversalCallState, change: ReversalChange): Promise<ReversalCallState> => {
      const current = nextAttempt(attempt.current, change.fingerprint, () => crypto.randomUUID())

      attempt.current = current

      try {
        const request = await change.send(current.key)

        notify(reversalOutcomeText(request))
        router.refresh()

        return { type: ReversalCallStateType.Done, request }
      } catch (error) {
        attempt.current = afterFailure(current, error)

        return { type: ReversalCallStateType.Failed, message: describeError(error) }
      }
    },
    IDLE_REVERSAL_CALL,
  )

  return { state, pending, run }
}
