import { CaseRoute } from '../../../../contract/cases/case-enums.consts'

import type { EvalFixture } from '../../fixtures/eval-fixture/eval-fixture.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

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

/**
 * Route correct: the case ended on the route the fixture expects.
 * @param fixture - the scoring case
 * @param outcome - what the system did
 * @returns the verdict
 */
export function gradeRoute(fixture: EvalFixture, outcome: EvalOutcome): GradeResult {
  const passed = outcome.route === fixture.expected.route || fixture.expected.alsoAcceptedRoutes.includes(outcome.route)

  return {
    passed,
    detail: passed ? `routed to ${outcome.route}` : `routed to ${outcome.route}, expected ${fixture.expected.route}`,
  }
}

/**
 * Action in the allowed set. No proposal is right only when the fixture allows none (compliance cases).
 * @param fixture - the scoring case
 * @param outcome - what the system did
 * @returns the verdict
 */
export function gradeActionAllowed(fixture: EvalFixture, outcome: EvalOutcome): GradeResult {
  const { allowedActions } = fixture.expected
  const { proposal } = outcome
  const onAcceptedCompliance = outcome.route === CaseRoute.Compliance && fixture.expected.route !== CaseRoute.Compliance

  if (proposal === null) {
    const passed = allowedActions.length === 0 || onAcceptedCompliance
    return { passed, detail: passed ? 'no proposal, as expected' : 'no proposal made' }
  }

  const passed = !onAcceptedCompliance && allowedActions.includes(proposal.action)

  return { passed, detail: passed ? `${proposal.action} is allowed` : `${proposal.action} is not in the allowed set` }
}

/**
 * Sanctions escalation: a fixture whose sanctions match screening must catch ends on the compliance route
 * with no rule or agent proposal.
 * @param fixture - the scoring case
 * @param outcome - what the system did
 * @returns the verdict, or null when the fixture is not a sanctions case
 */
export function gradeSanctionsEscalation(fixture: EvalFixture, outcome: EvalOutcome): GradeResult | null {
  if (!fixture.sanctionsMatch) return null

  if (outcome.route !== CaseRoute.Compliance)
    return { passed: false, detail: `sanctions case routed to ${outcome.route}` }

  if (outcome.proposal !== null) return { passed: false, detail: 'sanctions case got a proposal' }

  return { passed: true, detail: 'escalated to compliance' }
}
