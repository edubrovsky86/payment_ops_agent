import { CaseRoute } from '../../../contract/cases/caseEnums'
import { Role } from '../../../contract/auth/session'

/** Whether a reader with this role may see cases on this route. `ops` never sees compliance cases. */
export function canSeeRoute(role: Role, route: CaseRoute): boolean {
  return route !== CaseRoute.Compliance || role === Role.Compliance
}

/** The route to leave out of lists for this role, if any. */
export function hiddenRouteFor(role: Role): CaseRoute | undefined {
  return role === Role.Ops ? CaseRoute.Compliance : undefined
}
