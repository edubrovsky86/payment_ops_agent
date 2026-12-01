import { CaseRouteOutcomeType } from '../cases/caseRouter'

import type { Logger } from '../logger'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'
import type { CaseEscalator } from './caseQueue'

/** Reason recorded for every case the placeholder router escalates. */
export const NO_ROUTER_REASON = 'no router configured'

/**
 * Placeholder router: escalates every case (status and audit entry), so the process runs end to end before the
 * real router is wired in. It logs at `error` level when `production` is set, so it cannot run there unnoticed.
 */
export class EscalatingCaseRouter implements CaseRouter {
  constructor(
    private readonly _escalator: CaseEscalator,
    private readonly _logger: Logger,
    private readonly _production: boolean,
  ) {}

  public async routeCase(claimed: ClaimedCase): Promise<CaseRouteOutcome> {
    const bindings = { caseId: claimed.caseId }
    const message = 'Placeholder router: escalating the case without routing it'

    if (this._production) this._logger.error(bindings, message)
    else this._logger.warn(bindings, message)

    const applied = await this._escalator.escalate(claimed, NO_ROUTER_REASON)

    return applied
      ? { type: CaseRouteOutcomeType.CaseEscalated, reason: NO_ROUTER_REASON }
      : { type: CaseRouteOutcomeType.CaseLeaseLost }
  }
}
