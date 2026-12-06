import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../../cases/case-router.types'
import { attempt } from './attempt'

/** Case router that answers every case with a fixed outcome and records the cases it got. */
export class MockCaseRouter implements CaseRouter {
  constructor(outcome: (claimed: ClaimedCase) => CaseRouteOutcome) {
    this._outcome = outcome
  }

  public routeCase(claimed: ClaimedCase): Promise<CaseRouteOutcome> {
    return attempt(() => {
      this.routed.push(claimed)
      return this._outcome(claimed)
    })
  }

  public readonly routed: ClaimedCase[] = []
  private readonly _outcome: (claimed: ClaimedCase) => CaseRouteOutcome
}
