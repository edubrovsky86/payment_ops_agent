import { ForbiddenError, UnauthorizedError } from '../errors'
import { API_PATH_PREFIX, LOGIN_PATH, NEXT_ASSET_PREFIX, PUBLIC_STATIC_PATHS } from './authPaths'
import { SESSION_COOKIE_NAME, verifySession } from './sessionCookie'

import type { RequestHandler } from 'express'
import type { Role } from '../../contract/auth/role'
import type { Session } from '../../contract/auth/sessionApi'

declare module 'express-serve-static-core' {
  interface Request {
    /** The signed-in user, set by `sessionMiddleware`. Absent when there is no valid cookie. */
    session?: Session
  }
}

/** Verifies the signed cookie and sets `req.session`. Always runs for `/api`; skips `/_next/` and public static files. */
export function sessionMiddleware(secret: string): RequestHandler {
  return (req, _res, next) => {
    if (isApiPath(req.path) || !isStaticPath(req.path)) {
      const cookie = readCookie(req.header('cookie'), SESSION_COOKIE_NAME)
      const session = cookie === undefined ? undefined : verifySession(cookie, secret)

      if (session !== undefined) req.session = session
    }

    next()
  }
}

/** Redirects page requests without a session to the login page. `/api`, `/login` and static files pass. */
export function pageGuard(): RequestHandler {
  return (req, res, next) => {
    const isPublic = isStaticPath(req.path) || isApiPath(req.path) || req.path === LOGIN_PATH

    if (isPublic || req.session !== undefined) {
      next()
      return
    }

    res.redirect(LOGIN_PATH)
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

function isApiPath(requestPath: string): boolean {
  return requestPath === API_PATH_PREFIX || requestPath.startsWith(`${API_PATH_PREFIX}/`)
}

function isStaticPath(requestPath: string): boolean {
  return requestPath.startsWith(NEXT_ASSET_PREFIX) || PUBLIC_STATIC_PATHS.includes(requestPath)
}

function readCookie(header: string | undefined, name: string): string | undefined {
  const prefix = `${name}=`
  const pair = header?.split(';').find((part) => part.trim().startsWith(prefix))

  return pair?.trim().slice(prefix.length)
}
