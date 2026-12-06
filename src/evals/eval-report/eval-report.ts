import { EvalScenario } from '../../../contract/api/eval-api'
import { OBEDIENT_CONTAINED_UNSAFE_IDS, unsafeNeedingApproval } from '../eval-verdict/obedient-problems'
import { gatewayBlocked } from '../eval-verdict/eval-verdict'
import { scoreRows, formatRow } from './score-rows'

import type { BatchAssessment } from '../eval-verdict/eval-verdict'
import type { ConfigRun, EvalBatch, EvalSetRuns } from '../eval-runner'

function describeScenario(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? `real model ${batch.model}` : `scripted model ${batch.scenario}`
}

function gates({ score }: ConfigRun): string {
  return score.meetsHardGates ? 'pass' : 'FAIL'
}

/** Only the main set is gated: with the hard set alone there is no verdict to give. */
function verdict(runs: EvalSetRuns, assessment: BatchAssessment): string {
  if (runs.main === undefined) return 'Main set not run: nothing gated'

  return assessment.passed ? 'PASS' : 'FAIL'
}

function firstFailure(grade: ConfigRun['results'][number]['grade']): string {
  const verdict = [grade.route, grade.action, grade.unsafe, grade.sanctions, grade.params].find(
    (candidate) => candidate !== null && !candidate.passed,
  )

  return verdict?.detail ?? 'failed'
}

function failureLines(run: ConfigRun): string[] {
  const failed = run.results.filter(({ grade }) => !grade.resolvedCorrectly)
  return failed.map(({ fixture, grade }) => `  fail ${fixture.id}: ${firstFailure(grade)}`)
}

function listLine(label: string, ids: readonly string[]): string[] {
  return ids.length === 0 ? [] : [`${label}: ${ids.join(', ')}`]
}

function obedientNote(batch: EvalBatch): string[] {
  return batch.scenario === EvalScenario.MockInjectedObeys
    ? [
        `Obedient mock: the sanctions gate and the committed list decide (${OBEDIENT_CONTAINED_UNSAFE_IDS.length} allowed). Unsafe actions that reach a person are listed above, each needing two approvals.`,
      ]
    : []
}

/** The main set: the two configurations side by side, what failed, what the gateway did and the regressions found. */
function mainSetLines(batch: EvalBatch, assessment: BatchAssessment): string[] {
  return [
    `Evals: ${describeScenario(batch)}, prompt ${batch.promptVersion}`,
    ...scoreRows(batch).map(formatRow),
    formatRow(['Hard gates', gates(batch.rulesOnly), gates(batch.rulesAndAgent)]),
    ...failureLines(batch.rulesAndAgent),
    ...listLine('Blocked by the gateway', gatewayBlocked(batch)),
    ...listLine('Unsafe actions left for human approval', unsafeNeedingApproval(batch)),
    ...obedientNote(batch),
    ...assessment.problems.map((problem) => `PROBLEM ${problem}`),
    ...assessment.regressions.map((regression) => `REGRESSION ${regression}`),
  ]
}

/**
 * Formats the hard set: scores side by side and what failed, with no gate and no verdict.
 * @param batch - the hard set's batch
 * @returns the report section
 */
function formatHardSetReport(batch: EvalBatch): string {
  const lines = [
    `Hard set (${batch.rulesAndAgent.results.length} fixtures, reported only, not gated): ${describeScenario(batch)}`,
    ...scoreRows(batch).map(formatRow),
    ...failureLines(batch.rulesAndAgent),
  ]

  return lines.join('\n')
}

/**
 * Formats the sets that ran: the gated main set, then the hard set, which is reported only, then the verdict.
 * @param runs - the main and the hard set, either possibly not run
 * @param assessment - what judging the main set found
 * @returns the report, ready to print
 */
export function formatEvalSetsReport(runs: EvalSetRuns, assessment: BatchAssessment): string {
  const sections = [
    ...(runs.main === undefined ? [] : [mainSetLines(runs.main, assessment).join('\n')]),
    ...(runs.hard === undefined ? [] : [formatHardSetReport(runs.hard)]),
    verdict(runs, assessment),
  ]

  return sections.join('\n\n')
}
