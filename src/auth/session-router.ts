import express from 'express'

import { ValidationError } from '../../contract/errors/app.errors'
import { loginRequestSchema } from '../../contract/auth/session.types'
import { requireSession } from './auth-middleware/auth-middleware'
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS, signSession } from './session-cookie'
import { HttpStatus } from '../../contract/api/http-status.consts'

import type { Router } from 'express'
import type { AuthConfig } from './session-cookie'

/**
 * Routes mounted at `/api/session`. `POST` (mock login) and `DELETE` (logout) are public, `GET` needs a session.
 * Expects the JSON body parser to have run.
 */
export function createSessionRouter(config: AuthConfig): Router {
  const router = express.Router()
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.secureCookie, path: '/' } as const

  router.post('/', (req, res) => {
    const parsed = loginRequestSchema.safeParse(req.body)

    if (!parsed.success) throw new ValidationError('Invalid login request', { cause: parsed.error })

    res.cookie(SESSION_COOKIE_NAME, signSession(parsed.data, config.sessionSecret), {
      ...cookieOptions,
      maxAge: SESSION_MAX_AGE_MS,
    })

    res.json(parsed.data)
  })

  router.get('/', requireSession(), (req, res) => {
    res.json(req.session)
  })

  router.delete('/', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions)
    res.status(HttpStatus.NoContent).end()
  })

  return router
}
