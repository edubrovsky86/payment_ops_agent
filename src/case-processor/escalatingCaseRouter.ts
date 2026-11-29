import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'

/** Reason recorded for every case the placeholder router escalates. */
export const NO_ROUTER_REASON = 'no router configured'

/** Placeholder router: escalates every case. It lets the process run until the real router is wired in. */
export class EscalatingCaseRouter implements CaseRouter {
  public routeCase(_claimed: ClaimedCase): Promise<CaseRouteOutcome> {
    return Promise.resolve({ type: 'caseEscalated', reason: NO_ROUTER_REASON })
  }
}
