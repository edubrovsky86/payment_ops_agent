import { assertNever } from '../../../contract/errors/appErrors'

import type { CaseDetail } from '../../../contract/api'

/** Tags of `ReviewDecisionState`. */
export const ReviewDecisionStateType = {
  Idle: 'idle',
  Decided: 'decided',
  Failed: 'failed',
} as const

/**
 * The outcome of the last change sent to a case (a decision, an edited proposal or a customer reply). Whether one
 * is on its way is the action's pending flag, not a state.
 */
export type ReviewDecisionState =
  | { readonly type: typeof ReviewDecisionStateType.Idle }
  | { readonly type: typeof ReviewDecisionStateType.Decided; readonly detail: CaseDetail }
  | { readonly type: typeof ReviewDecisionStateType.Failed; readonly message: string }

/** Tags of `ReviewDecisionEvent`. */
export const ReviewDecisionEventType = {
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const

/** How a sent change ended. */
export type ReviewDecisionEvent =
  | { readonly type: typeof ReviewDecisionEventType.Succeeded; readonly detail: CaseDetail }
  | { readonly type: typeof ReviewDecisionEventType.Failed; readonly message: string }

export const IDLE_REVIEW_DECISION: ReviewDecisionState = { type: ReviewDecisionStateType.Idle }

/**
 * Reducer of a review decision. A decided case stays decided; a failure leaves room for a new attempt.
 * @param state - current state
 * @param event - what happened
 * @returns the next state
 */
export function reviewDecisionReducer(state: ReviewDecisionState, event: ReviewDecisionEvent): ReviewDecisionState {
  if (state.type === ReviewDecisionStateType.Decided) return state

  switch (event.type) {
    case ReviewDecisionEventType.Succeeded:
      return { type: ReviewDecisionStateType.Decided, detail: event.detail }
    case ReviewDecisionEventType.Failed:
      return { type: ReviewDecisionStateType.Failed, message: event.message }
    default:
      return assertNever(event)
  }
}
