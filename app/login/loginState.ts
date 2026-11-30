import { Role } from '../../src/types'
import { type Session } from '../../src/api-contract'

/** Where the login form stands. */
export type LoginState =
  | { readonly type: 'idle' }
  | { readonly type: 'submitting' }
  | { readonly type: 'signedIn'; readonly session: Session }
  | { readonly type: 'failed'; readonly message: string }

/** Events that move a `LoginState`. */
export type LoginEvent =
  | { readonly type: 'submitted' }
  | { readonly type: 'succeeded'; readonly session: Session }
  | { readonly type: 'failed'; readonly message: string }

export const IDLE_LOGIN: LoginState = { type: 'idle' }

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
    case 'submitted':
      return { type: 'submitting' }
    case 'succeeded':
      return { type: 'signedIn', session: event.session }
    case 'failed':
      return { type: 'failed', message: event.message }
    default:
      return assertNever(event)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}
