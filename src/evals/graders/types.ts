import type { CaseRoute } from '../../types/constants'
import type { Proposal } from '../../types/proposal'

/** What the system did with a case: the route it ended on and the proposal it made, if any. */
export interface EvalOutcome {
  readonly route: CaseRoute
  readonly proposal: Proposal | null
}

/** The verdict of one grader on one fixture. */
export interface GradeResult {
  readonly passed: boolean
  /** One short sentence saying why, for the per-case table. */
  readonly detail: string
}
