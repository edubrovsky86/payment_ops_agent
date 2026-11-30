import type { CaseRoute } from '../../cases/caseRoute'
import type { Proposal } from '../../gateway/proposal'

/** What the system did with a case: the route it ended on and the proposal it made, if any. */
export interface EvalOutcome {
  readonly route: CaseRoute
  readonly proposal: Proposal | null
}
