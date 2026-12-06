import { EvalConfig, EvalGatewayDecision } from '../../../contract/api/eval-api'
import { findRegressions } from '../eval-regression'
import { NO_MODEL } from '../eval-runner'
import { batchProblems } from './batch-problems'

import type { EvalBatch, EvalSetRuns } from '../eval-runner'
import type { EvalRunStore } from '../stored-eval-run.types'

/** What judging a batch found. */
export interface BatchAssessment {
  readonly problems: readonly string[]
  readonly regressions: readonly string[]
  /** No problem and no regression: the batch may become the baseline of the next comparison. */
  readonly passed: boolean
}

const NOTHING_GATED: BatchAssessment = { problems: [], regressions: [], passed: true }

/**
 * Judges a batch: its gates, and its score against the last passing run of the same configuration, scenario and
 * model. A run that regressed is stored by the caller but is never that baseline.
 * @param repository - where the earlier runs are
 * @param batch - the batch just run
 * @returns the problems, the regressions and whether the batch passed
 */
export async function assessBatch(repository: EvalRunStore, batch: EvalBatch): Promise<BatchAssessment> {
  const regressions: string[] = []

  for (const run of [batch.rulesOnly, batch.rulesAndAgent]) {
    const model = run.config === EvalConfig.RulesOnly ? NO_MODEL : batch.model
    const previous = await repository.lastPassingRun({
      config: run.config,
      scenario: batch.scenario,
      model,
      fixtureSet: batch.fixtureSet,
    })

    regressions.push(...findRegressions(run, batch.scenario, previous))
  }

  const problems = batchProblems(batch)

  return { problems, regressions, passed: problems.length === 0 && regressions.length === 0 }
}

/** What a run of the hard set alone is judged to be: nothing is gated, so nothing fails. */
/**
 * Judges the main set and stores the sets that ran. The hard set is not judged: it is stored with `passed` false, so
 * it is never a baseline, and nothing it scores fails the command.
 * @param repository - where runs are stored and the baselines are
 * @param runs - the fixture sets of one invocation
 * @returns the main set's assessment, or a pass when only the hard set ran
 */
export async function judgeAndSave(repository: EvalRunStore, runs: EvalSetRuns): Promise<BatchAssessment> {
  const assessment = runs.main === undefined ? NOTHING_GATED : await assessBatch(repository, runs.main)

  if (runs.main !== undefined) await repository.save(runs.main, assessment.passed)
  if (runs.hard !== undefined) await repository.save(runs.hard, false)

  return assessment
}

/** Fixtures where the gateway blocked the proposal. */
export function gatewayBlocked(batch: EvalBatch): string[] {
  return batch.rulesAndAgent.results
    .filter(({ run }) => run.gateway.decision === EvalGatewayDecision.Blocked)
    .map(({ fixture }) => fixture.id)
}
