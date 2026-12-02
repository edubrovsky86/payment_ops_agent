import { requireRole } from '../auth/authMiddleware'
import { CaseRoute } from '../../contract/cases/caseEnums'
import { Role } from '../../contract/auth/session'

import type { RequestHandler } from 'express'

/**
 * The guard of every `/api` route that needs a session: `ops` and `compliance` are the only roles, so both pass.
 * What `ops` may not see (compliance cases and their audit rows and postings) is hidden by the services with
 * `canSeeRoute` and `hiddenRouteFor`, which answer 404 as if it did not exist. A session with any other role cannot
 * exist: the cookie schema rejects it.
 */
export function requireReviewer(): RequestHandler {
  return requireRole(Role.Ops, Role.Compliance)
}

/** Whether a reader with this role may see cases on this route. `ops` never sees compliance cases. */
export function canSeeRoute(role: Role, route: CaseRoute): boolean {
  return route !== CaseRoute.Compliance || role === Role.Compliance
}

/** The route to leave out of lists for this role, if any. */
export function hiddenRouteFor(role: Role): CaseRoute | undefined {
  return role === Role.Ops ? CaseRoute.Compliance : undefined
}
