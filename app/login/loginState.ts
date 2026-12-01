import { assertNever } from '../../contract/errors/unreachableError'
import { Role } from '../../contract/auth/role'
import { type Session } from '../../contract/auth/sessionApi'

/** Tags of `LoginState`. */
export const LoginStateType = {
  Idle: 'idle',
  Submitting: 'submitting',
  SignedIn: 'signedIn',
  Failed: 'failed',
} as const

/** Where the login form stands. */
export type LoginState =
  | { readonly type: typeof LoginStateType.Idle }
  | { readonly type: typeof LoginStateType.Submitting }
  | { readonly type: typeof LoginStateType.SignedIn; readonly session: Session }
  | { readonly type: typeof LoginStateType.Failed; readonly message: string }

/** Tags of `LoginEvent`. */
export const LoginEventType = {
  Submitted: 'submitted',
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const

/** Events that move a `LoginState`. */
export type LoginEvent =
  | { readonly type: typeof LoginEventType.Submitted }
  | { readonly type: typeof LoginEventType.Succeeded; readonly session: Session }
  | { readonly type: typeof LoginEventType.Failed; readonly message: string }

export const IDLE_LOGIN: LoginState = { type: LoginStateType.Idle }

/** The role preselected in the form. */
export const DEFAULT_LOGIN_ROLE = Role.Ops

/**
 * Reducer of the login form.
 * @param _state - current state (every event replaces it)
 * @param event - what happened
 * @returns the next state
 */
export function loginReducer(_state: LoginState, event: LoginEvent): LoginState {
  switch (event.type) {
    case LoginEventType.Submitted:
      return { type: LoginStateType.Submitting }
    case LoginEventType.Succeeded:
      return { type: LoginStateType.SignedIn, session: event.session }
    case LoginEventType.Failed:
      return { type: LoginStateType.Failed, message: event.message }
    default:
      return assertNever(event)
  }
}
