'use client'

import { useRouter } from 'next/navigation'
import { useActionState } from 'react'

import { describeError } from '../api-client/failed-call'
import { useApiClient } from '../api-client/use-api-client'
import {
  DEFAULT_LOGIN_ROLE,
  IDLE_LOGIN,
  INVALID_LOGIN_MESSAGE,
  LoginStateType,
  readLoginForm,
  type LoginState,
} from './login-state'

/** State and form action of the login form. */
export interface LoginForm {
  readonly state: LoginState
  /** The form's `action`: reads the fields and signs in. */
  readonly signIn: (form: FormData) => void
}

const AFTER_LOGIN_PATH = '/'

/**
 * Signs in with `POST /api/session` (a mock login) and moves on to the overview.
 * @returns the state of the last attempt and the form action
 */
export function useLogin(): LoginForm {
  const client = useApiClient()
  const router = useRouter()

  const [state, signIn] = useActionState(async (_previous: LoginState, form: FormData): Promise<LoginState> => {
    const request = readLoginForm(form)
    // Only reachable around the disabled button, so the default role is good enough here.
    if (request === null)
      return { type: LoginStateType.Failed, message: INVALID_LOGIN_MESSAGE, role: DEFAULT_LOGIN_ROLE }

    try {
      const session = await client.login(request)

      router.push(AFTER_LOGIN_PATH)
      router.refresh()

      return { type: LoginStateType.SignedIn, session }
    } catch (error) {
      return { type: LoginStateType.Failed, message: describeError(error), role: request.role }
    }
  }, IDLE_LOGIN)

  return { state, signIn }
}
