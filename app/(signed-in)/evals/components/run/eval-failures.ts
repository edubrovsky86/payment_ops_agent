import type { EvalCaseResult, EvalCategory, EvalGatewayDecision, EvalRun } from '../../../../../contract/api/eval-api'

/** A fixture one configuration did not resolve correctly. */
export interface EvalFailure {
  readonly fixture: string
  readonly category: EvalCategory
  readonly detail: string
  readonly gateway: EvalGatewayDecision
}

/** The configurations of a run, as the keys of `EvalRun`. */
export type EvalConfigKey = 'rulesOnly' | 'rulesAndAgent'

function toFailure(fixture: string, category: EvalCategory, result: EvalCaseResult): EvalFailure {
  return { fixture, category, detail: result.detail, gateway: result.gateway }
}

/**
 * The fixtures a configuration got wrong, with the grader's reason.
 * @param run - the run to read
 * @param config - which configuration
 * @returns one entry per failed fixture, in fixture order
 */
export function listFailures(run: EvalRun, config: EvalConfigKey): EvalFailure[] {
  return run.results
    .filter((result) => !result[config].passed)
    .map((result) => toFailure(result.fixture, result.category, result[config]))
}
