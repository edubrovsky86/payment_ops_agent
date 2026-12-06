'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useRef } from 'react'

import { describeError, isProposalChanged } from '../../../api-client/failed-call'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../../../api-client/idempotency-keys'
import {
  IDLE_CASE_CHANGE,
  caseChangeReducer,
  type CaseChangeState,
  type ChangeSubject,
  CaseChangeEventType,
} from './case-change-state'

import type { CaseDetail } from '../../../../contract/api/case-detail-api.types'

/** One change to send: what it is about, what identifies its content, and the call that sends it with a key. */
export interface CaseChange {
  readonly subject: ChangeSubject
  readonly fingerprint: string
  readonly send: (idempotencyKey: string) => Promise<CaseDetail>
}

/** State of one change to a case, whether it is on its way, and the action that sends it. */
export interface CaseCall {
  readonly state: CaseChangeState
  /** True from sending until the page shows the result. */
  readonly pending: boolean
  /**
   * Sends a change. Call it from a form action or inside `startTransition`. `fingerprint` identifies the request
   * content: an identical retry after a network failure reuses its idempotency key, any other request gets a new
   * one (`idempotency-keys.ts`). `subject` is the proposal a decision is about; its outcome carries it.
   */
  readonly run: (change: CaseChange) => void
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
    async (previous: CaseChangeState, change: CaseChange): Promise<CaseChangeState> => {
      const current = nextAttempt(attempt.current, change.fingerprint, () => crypto.randomUUID())

      attempt.current = current

      try {
        const detail = await change.send(current.key)

        router.refresh()

        return caseChangeReducer(previous, { type: CaseChangeEventType.Succeeded, subject: change.subject, detail })
      } catch (error) {
        attempt.current = afterFailure(current, error)

        return caseChangeReducer(previous, {
          type: CaseChangeEventType.Failed,
          subject: change.subject,
          message: describeError(error),
          proposalChanged: isProposalChanged(error),
        })
      }
    },
    IDLE_CASE_CHANGE,
  )

  return { state, pending, run: dispatch }
}
