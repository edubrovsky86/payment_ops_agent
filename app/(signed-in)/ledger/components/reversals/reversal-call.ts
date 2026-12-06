import { assertNever } from '../../../../../contract/errors/assert-never'
import { ReversalRequestStatus } from '../../../../../contract/ledger/ledger-enums.consts'

import type { ReversalRequestView } from '../../../../../contract/api/reversal-api.types'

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
