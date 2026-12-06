import { loginRequestSchema, Role, type LoginRequest, type Session } from '../../contract/auth/session.types'

/** Tags of `LoginState`. */
export const LoginStateType = {
  Idle: 'idle',
  SignedIn: 'signedIn',
  Failed: 'failed',
} as const

/**
 * How the last sign-in ended. While one runs, the form's pending status says so. A failure keeps the role that was
 * picked: the form action resets the radios to their default, so the form makes it the default.
 */
export type LoginState =
  | { readonly type: typeof LoginStateType.Idle }
  | { readonly type: typeof LoginStateType.SignedIn; readonly session: Session }
  | { readonly type: typeof LoginStateType.Failed; readonly message: string; readonly role: Role }

export const IDLE_LOGIN: LoginState = { type: LoginStateType.Idle }

/** The role preselected in the form. */
export const DEFAULT_LOGIN_ROLE = Role.Ops

/**
 * The role the form preselects: the one of a failed attempt, so another try keeps it.
 * @param state - how the last sign-in ended
 * @returns the role to check
 */
export function preselectedRole(state: LoginState): Role {
  return state.type === LoginStateType.Failed ? state.role : DEFAULT_LOGIN_ROLE
}

/** Shown when the form holds no valid role and name, which the disabled button normally prevents. */
export const INVALID_LOGIN_MESSAGE = 'Pick a role and enter a display name.'

/**
 * Reads the login form's fields.
 * @param form - the submitted form data (`role`, `displayName`)
 * @returns the request to send, with the name trimmed, or `null` when a field is missing or invalid
 */
export function readLoginForm(form: FormData): LoginRequest | null {
  const parsed = loginRequestSchema.safeParse({ role: form.get('role'), displayName: form.get('displayName') })

  return parsed.success ? parsed.data : null
}
