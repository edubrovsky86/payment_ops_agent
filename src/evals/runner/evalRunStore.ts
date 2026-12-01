import type { EvalConfig, EvalScenario } from '../../../contract/api/evalApi'
import type { EvalBatch } from './evalRunResult'
import type { StoredEvalBatch, StoredEvalRun } from './storedEvalRun'

/** Stored eval runs. `EvalRunRepository` implements it on Postgres. Runs are only added. */
export interface EvalRunStore {
  /**
   * Stores both configurations of a batch and every fixture result.
   * @param passed - the gates held and the score did not regress. Only a passing run is a baseline.
   */
  save(batch: EvalBatch, passed: boolean): Promise<void>

  /** The most recent passing run of a configuration, scenario and model: the baseline the next run is compared with. */
  lastPassingRun(selector: RunSelector): Promise<StoredEvalRun | undefined>

  /** The most recent batch of a scenario, or undefined before the first. */
  latestBatch(scenario: EvalScenario): Promise<StoredEvalBatch | undefined>
}

/** Which runs are the same kind: same configuration, scenario and model. */
export interface RunSelector {
  readonly config: EvalConfig
  readonly scenario: EvalScenario
  readonly model: string
}
