import { assertNever } from '../../../../../contract/errors/assertNever'
import { ReversalRequestStatus } from '../../../../../contract/ledger/ledgerEnums.consts'

import type { ReversalRequestView } from '../../../../../contract/api/reversalApi.types'

/** Tags of `ReversalCallState`. */
export const ReversalCallStateType = {
  Idle: 'idle',
  Done: 'done',
  Failed: 'failed',
} as const

/** The outcome of the last change sent to a reversal request. Whether one is on its way is the action's pending flag. */
export type ReversalCallState =
  | { readonly type: typeof ReversalCallStateType.Idle }
  | { readonly type: typeof ReversalCallStateType.Done; readonly request: ReversalRequestView }
  | { readonly type: typeof ReversalCallStateType.Failed; readonly message: string }

export const IDLE_REVERSAL_CALL: ReversalCallState = { type: ReversalCallStateType.Idle }

/**
 * What a reviewer is told after a change to a reversal request, from the request as the gateway left it.
 * @param request - the request after the change
 * @returns the status text
 */
export function reversalOutcomeText(request: ReversalRequestView): string {
  switch (request.status) {
    case ReversalRequestStatus.Open: {
      const approvals = request.decisions.length

      return approvals === 0
        ? `Reversal requested. It needs ${request.approvalsRequired} approvals from other reviewers.`
        : `Approval recorded: ${approvals} of ${request.approvalsRequired}.`
    }
    case ReversalRequestStatus.Posted:
      return `Reversal posted as ${request.reversalId ?? 'a new transaction'}.`
    case ReversalRequestStatus.Rejected:
      return 'Reversal request closed. Nothing was posted.'
    default:
      return assertNever(request.status)
  }
}

/**
 * What a reversal form's status region says: that the change is on its way, then what the gateway did.
 * @param pending - whether the change is on its way
 * @param state - the outcome of the last change
 * @param sendingText - what is said while it is on its way
 * @returns the status text, empty when there is nothing to say
 */
export function reversalStatusText(pending: boolean, state: ReversalCallState, sendingText: string): string {
  if (pending) return sendingText

  return state.type === ReversalCallStateType.Done ? reversalOutcomeText(state.request) : ''
}
