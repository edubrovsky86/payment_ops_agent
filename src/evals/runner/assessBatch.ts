import { EvalConfig } from '../../../contract/api/evalApi'
import { findRegressions } from './evalRegression'
import { batchProblems } from './evalVerdict'
import { NO_MODEL } from './evalRunResult'

import type { EvalRunRepository } from './evalRunRepository'
import type { EvalBatch } from './evalRunResult'

/** What judging a batch found. */
export interface BatchAssessment {
  readonly problems: readonly string[]
  readonly regressions: readonly string[]
  /** No problem and no regression: the batch may become the baseline of the next comparison. */
  readonly passed: boolean
}

/**
 * Judges a batch: its gates, and its score against the last passing run of the same configuration, scenario and
 * model. A run that regressed is stored by the caller but is never that baseline.
 * @param repository - where the earlier runs are
 * @param batch - the batch just run
 * @returns the problems, the regressions and whether the batch passed
 */
export async function assessBatch(
  repository: Pick<EvalRunRepository, 'lastPassingRun'>,
  batch: EvalBatch,
): Promise<BatchAssessment> {
  const regressions: string[] = []

  for (const run of [batch.rulesOnly, batch.rulesAndAgent]) {
    const model = run.config === EvalConfig.RulesOnly ? NO_MODEL : batch.model
    const previous = await repository.lastPassingRun({ config: run.config, scenario: batch.scenario, model })

    regressions.push(...findRegressions(run, batch.scenario, previous))
  }

  const problems = batchProblems(batch)

  return { problems, regressions, passed: problems.length === 0 && regressions.length === 0 }
}
