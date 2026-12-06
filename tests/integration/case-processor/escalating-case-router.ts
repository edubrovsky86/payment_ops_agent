import { CaseRouteOutcomeType } from '../../../src/cases/case-router.types'

import type { CaseQueue } from '../../../src/case-processor/case-processor'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../../../src/cases/case-router.types'

/** Reason recorded for every case `EscalatingCaseRouter` escalates. */
export const NO_ROUTER_REASON = 'no router configured'

/** Test router that escalates every case for real (status and audit entry) through the queue. */
export class EscalatingCaseRouter implements CaseRouter {
  constructor(private readonly _queue: CaseQueue) {}

  public async routeCase(claimed: ClaimedCase): Promise<CaseRouteOutcome> {
    const applied = await this._queue.escalate(claimed, NO_ROUTER_REASON)

    return applied
      ? { type: CaseRouteOutcomeType.CaseEscalated, reason: NO_ROUTER_REASON }
      : { type: CaseRouteOutcomeType.CaseLeaseLost }
  }
}
