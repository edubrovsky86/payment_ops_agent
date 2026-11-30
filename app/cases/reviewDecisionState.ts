import type { CaseDetail } from '../../src/api-contract'

/** Where a review decision (approve or reject) stands. */
export type ReviewDecisionState =
  | { readonly type: 'idle' }
  | { readonly type: 'submitting' }
  | { readonly type: 'decided'; readonly detail: CaseDetail }
  | { readonly type: 'failed'; readonly message: string }

/** Events that move a `ReviewDecisionState`. */
export type ReviewDecisionEvent =
  | { readonly type: 'submitted' }
  | { readonly type: 'succeeded'; readonly detail: CaseDetail }
  | { readonly type: 'failed'; readonly message: string }

export const IDLE_REVIEW_DECISION: ReviewDecisionState = { type: 'idle' }

/**
 * Reducer of a review decision. A decided case stays decided.
 * @param state - current state
 * @param event - what happened
 * @returns the next state
 */
export function reviewDecisionReducer(state: ReviewDecisionState, event: ReviewDecisionEvent): ReviewDecisionState {
  if (state.type === 'decided') return state

  switch (event.type) {
    case 'submitted':
      return { type: 'submitting' }
    case 'succeeded':
      return { type: 'decided', detail: event.detail }
    case 'failed':
      return { type: 'failed', message: event.message }
    default:
      return assertNever(event)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}
