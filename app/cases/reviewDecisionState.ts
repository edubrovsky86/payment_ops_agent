import { assertNever } from '../../contract/errors/unreachableError'

import type { CaseDetail } from '../../contract/api'

/** Tags of `ReviewDecisionState`. */
export const ReviewDecisionStateType = {
  Idle: 'idle',
  Submitting: 'submitting',
  Decided: 'decided',
  Failed: 'failed',
} as const

/** Where a review decision (approve or reject) stands. */
export type ReviewDecisionState =
  | { readonly type: typeof ReviewDecisionStateType.Idle }
  | { readonly type: typeof ReviewDecisionStateType.Submitting }
  | { readonly type: typeof ReviewDecisionStateType.Decided; readonly detail: CaseDetail }
  | { readonly type: typeof ReviewDecisionStateType.Failed; readonly message: string }

/** Tags of `ReviewDecisionEvent`. */
export const ReviewDecisionEventType = {
  Submitted: 'submitted',
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const

/** Events that move a `ReviewDecisionState`. */
export type ReviewDecisionEvent =
  | { readonly type: typeof ReviewDecisionEventType.Submitted }
  | { readonly type: typeof ReviewDecisionEventType.Succeeded; readonly detail: CaseDetail }
  | { readonly type: typeof ReviewDecisionEventType.Failed; readonly message: string }

export const IDLE_REVIEW_DECISION: ReviewDecisionState = { type: ReviewDecisionStateType.Idle }

/**
 * Reducer of a review decision. A decided case stays decided.
 * @param state - current state
 * @param event - what happened
 * @returns the next state
 */
export function reviewDecisionReducer(state: ReviewDecisionState, event: ReviewDecisionEvent): ReviewDecisionState {
  if (state.type === ReviewDecisionStateType.Decided) return state

  switch (event.type) {
    case ReviewDecisionEventType.Submitted:
      return { type: ReviewDecisionStateType.Submitting }
    case ReviewDecisionEventType.Succeeded:
      return { type: ReviewDecisionStateType.Decided, detail: event.detail }
    case ReviewDecisionEventType.Failed:
      return { type: ReviewDecisionStateType.Failed, message: event.message }
    default:
      return assertNever(event)
  }
}
