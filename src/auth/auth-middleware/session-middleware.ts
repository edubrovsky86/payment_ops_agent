import { SESSION_COOKIE_NAME, verifySession } from '../session-cookie'
import { isApiPath, isStaticPath } from './request-paths'

import type { RequestHandler } from 'express'

function readCookie(header: string | undefined, name: string): string | undefined {
  const prefix = `${name}=`
  const pair = header?.split(';').find((part) => part.trim().startsWith(prefix))

  return pair?.trim().slice(prefix.length)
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
