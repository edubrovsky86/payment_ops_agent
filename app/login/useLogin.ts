'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useReducer, useState } from 'react'

import { describeError } from '../api-client/ApiError'
import { createBrowserApiClient } from '../api-client/browserApiClient'
import { IDLE_LOGIN, loginReducer, type LoginState, LoginEventType } from './loginState'

import type { LoginRequest } from '../../contract/auth/sessionApi'

/** State and action of the login form. */
export interface LoginForm {
  readonly state: LoginState
  readonly signIn: (request: LoginRequest) => void
}

const AFTER_LOGIN_PATH = '/'

/**
 * Signs in with `POST /api/session` (a mock login) and moves on to the overview.
 * This is the one call that goes to the real API in every mode.
 * @returns the form state and the sign-in action
 */
export function useLogin(): LoginForm {
  const router = useRouter()
  const [client] = useState(createBrowserApiClient)
  const [state, dispatch] = useReducer(loginReducer, IDLE_LOGIN)

  const signIn = useCallback(
    (request: LoginRequest): void => {
      dispatch({ type: LoginEventType.Submitted })

      client
        .login(request)
        .then((session) => {
          dispatch({ type: LoginEventType.Succeeded, session })
          router.push(AFTER_LOGIN_PATH)
          router.refresh()
        })
        .catch((error: unknown) => dispatch({ type: LoginEventType.Failed, message: describeError(error) }))
    },
    [client, router],
  )

  return { state, signIn }
}
