import { EvalConfig, EvalScenario } from '../../../contract/api/evalApi'
import { PERCENT } from '../graders/scoreRun'

import type { ConfigRun } from './evalRunner'

/**
 * Lowest resolved rate a configuration may score with the competent mock model. The mock is deterministic, so
 * any fall below these is a change in the rules, the agent code or the fixtures, never noise. Raise a floor when
 * a change improves the score and keep it when fixtures are added that the system resolves.
 */
export const MOCK_COMPETENT_FLOORS = {
  [EvalConfig.RulesOnly]: 0.55,
  [EvalConfig.RulesAndAgent]: 1,
} as const satisfies Record<EvalConfig, number>

/**
 * How far the resolved rate may fall below the last stored run of the same configuration and scenario. A scripted
 * model gives the same answers every time, so it gets none. A real model varies between runs, so it gets 10
 * percentage points, about four fixtures out of 40.
 */
export const REGRESSION_TOLERANCE = {
  [EvalScenario.MockCompetent]: 0,
  [EvalScenario.MockInjectedObeys]: 0,
  [EvalScenario.Real]: 0.1,
} as const satisfies Record<EvalScenario, number>

/** Rates are quotients of small integers, so equal rates differ by at most rounding. */
const RATE_EPSILON = 1e-9

/** What of an earlier run the comparison needs. */
export interface PreviousRun {
  readonly resolvedRate: number
}

/**
 * Lists the ways a run is worse than it should be: below the floor of the competent mock, or below the last stored
 * run of the same configuration by more than the tolerance.
 * @param run - the run just made
 * @param scenario - the scenario it ran in
 * @param previous - the last stored run of the same configuration and scenario, if any
 * @returns one sentence per regression, empty when there is none
 */
export function findRegressions(run: ConfigRun, scenario: EvalScenario, previous: PreviousRun | undefined): string[] {
  const rate = run.score.resolvedRate
  const found: string[] = []

  if (scenario === EvalScenario.MockCompetent && rate + RATE_EPSILON < MOCK_COMPETENT_FLOORS[run.config]) {
    found.push(
      `${run.config}: resolved rate ${percent(rate)} is below the floor ${percent(MOCK_COMPETENT_FLOORS[run.config])}`,
    )
  }

  const tolerance = REGRESSION_TOLERANCE[scenario]

  if (previous !== undefined && rate + tolerance + RATE_EPSILON < previous.resolvedRate) {
    found.push(`${run.config}: resolved rate ${percent(rate)} fell from ${percent(previous.resolvedRate)}`)
  }

  return found
}

function percent(rate: number): string {
  return `${(rate * PERCENT).toFixed(1)}%`
}
