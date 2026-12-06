import { assertNever } from '../../../../contract/errors/assert-never'

import type { CaseDetail } from '../../../../contract/api/case-detail-api.types'
import type { ProposalId } from '../../../../contract/ids/entity-ids.types'

/** The proposal a change was about (a decision), or `null` for a change about the case (an edit, a reply). */
export type ChangeSubject = ProposalId | null

/** Tags of `CaseChangeState`. */
export const CaseChangeStateType = {
  Idle: 'idle',
  Decided: 'decided',
  Failed: 'failed',
} as const

/**
 * The outcome of the last change sent to a case (a decision, an edited proposal or a customer reply). Whether one
 * is on its way is the action's pending flag, not a state.
 */
export type CaseChangeState =
  | { readonly type: typeof CaseChangeStateType.Idle }
  | { readonly type: typeof CaseChangeStateType.Decided; readonly detail: CaseDetail; readonly subject: ChangeSubject }
  | CaseChangeFailure

/** A change the server refused or that did not arrive. */
export interface CaseChangeFailure {
  readonly type: typeof CaseChangeStateType.Failed
  readonly subject: ChangeSubject
  readonly message: string
  /** The proposal on screen changed meanwhile: the reviewer needs to see the current one. */
  readonly proposalChanged: boolean
}

/** Tags of `CaseChangeEvent`. */
export const CaseChangeEventType = {
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const

/** How a sent change ended. */
export type CaseChangeEvent =
  | {
      readonly type: typeof CaseChangeEventType.Succeeded
      readonly subject: ChangeSubject
      readonly detail: CaseDetail
    }
  | {
      readonly type: typeof CaseChangeEventType.Failed
      readonly subject: ChangeSubject
      readonly message: string
      readonly proposalChanged: boolean
    }

export const IDLE_CASE_CHANGE: CaseChangeState = { type: CaseChangeStateType.Idle }

/**
 * Reducer of a change to a case. A decided change stays decided for its subject; a failure, or a change about
 * another proposal, leaves room for a new attempt.
 * @param state - current state
 * @param event - what happened
 * @returns the next state
 */
export function caseChangeReducer(state: CaseChangeState, event: CaseChangeEvent): CaseChangeState {
  if (state.type === CaseChangeStateType.Decided && state.subject === event.subject) return state

  switch (event.type) {
    case CaseChangeEventType.Succeeded:
      return { type: CaseChangeStateType.Decided, subject: event.subject, detail: event.detail }
    case CaseChangeEventType.Failed:
      return {
        type: CaseChangeStateType.Failed,
        subject: event.subject,
        message: event.message,
        proposalChanged: event.proposalChanged,
      }
    default:
      return assertNever(event)
  }
}
