import { requireRole } from '../../auth'
import { Role } from '../../../contract/auth/session'

import type { RequestHandler } from 'express'

/**
 * The guard of every `/api` route that needs a session: `ops` and `compliance` are the only roles, so both pass.
 * What `ops` may not see (compliance cases and their audit rows and postings) is hidden by the services, which
 * answer 404 as if it did not exist. A session with any other role cannot exist: the cookie schema rejects it.
 */
export function requireReviewer(): RequestHandler {
  return requireRole(Role.Ops, Role.Compliance)
}
