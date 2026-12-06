import { ForbiddenError, UnauthorizedError } from '../../../contract/errors/app.errors'

import type { RequestHandler } from 'express'
import type { Role, Session } from '../../../contract/auth/session.types'

declare module 'express-serve-static-core' {
  interface Request {
    /** The signed-in user, set by `sessionMiddleware`. Absent when there is no valid cookie. */
    session?: Session
  }
}

/** Route guard: 401 without a session. */
export function requireSession(): RequestHandler {
  return (req, _res, next) => {
    if (req.session === undefined) throw new UnauthorizedError()
    next()
  }
}

/** Route guard: 401 without a session, 403 when the session's role is not one of `roles`. */
export function requireRole(...roles: readonly Role[]): RequestHandler {
  return (req, _res, next) => {
    if (req.session === undefined) throw new UnauthorizedError()
    if (!roles.includes(req.session.role)) throw new ForbiddenError()
    next()
  }
}
