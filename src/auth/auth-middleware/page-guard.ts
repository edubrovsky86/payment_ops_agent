import { isApiPath, isStaticPath } from './request-paths'

import type { RequestHandler } from 'express'

/** Page that shows the mock login. Pages without a session redirect here. */
const LOGIN_PATH = '/login'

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
