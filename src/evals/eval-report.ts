import { EvalScenario, formatMicroUsd } from '../../contract/api/eval-api'
import { PERCENT } from './graders/score-run'
import { OBEDIENT_CONTAINED_UNSAFE_IDS, gatewayBlocked, unsafeNeedingApproval } from './eval-verdict'

import type { BatchAssessment } from './eval-verdict'
import type { ConfigRun, EvalBatch, EvalSetRuns } from './eval-runner'

const COLUMN_WIDTH = 16
/** The metric name column is twice as wide as a value column. */
const METRIC_COLUMN_WIDTH = COLUMN_WIDTH * 2
const MS_PER_SECOND = 1_000

type Row = readonly [string, string, string]

function describeScenario(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? `real model ${batch.model}` : `scripted model ${batch.scenario}`
}

/** A scripted model's rate checks the wiring: it is not the agent's result. */
function agentColumn(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? 'Rules + agent' : 'Rules + agent (wiring check)'
}

function resolved({ score }: ConfigRun): string {
  return `${score.resolvedCorrectly}/${score.total} (${Math.round(score.resolvedRate * PERCENT)}%)`
}

function sanctions({ score }: ConfigRun): string {
  return `${score.sanctionsEscalated}/${score.sanctionsTotal}`
}

function whoAnswers(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? 'real model' : 'scripted model'
}

function perCase({ usage }: ConfigRun): string {
  if (usage.agentCases === 0) return '-'

  const total = usage.inputTokens + usage.cacheReadInputTokens + usage.cacheWriteInputTokens + usage.outputTokens
  const tokens = Math.round(total / usage.agentCases)
  const seconds = (usage.latencyMsTotal / usage.agentCases / MS_PER_SECOND).toFixed(1)

  return `${tokens} tok / ${seconds} s`
}

function cacheTokens({ usage }: ConfigRun): string {
  return usage.agentCases === 0 ? '-' : `${usage.cacheReadInputTokens} / ${usage.cacheWriteInputTokens}`
}

/** A model without a price shows `unknown`, never a cost of zero. */
function runCost({ usage }: ConfigRun): string {
  if (usage.agentCases === 0) return '-'

  return usage.costMicroUsd === undefined ? 'unknown (no price for this model)' : formatMicroUsd(usage.costMicroUsd)
}

function scoreRows(batch: EvalBatch): Row[] {
  const { rulesOnly, rulesAndAgent } = batch

  return [
    ['Metric', 'Rules only (real code)', agentColumn(batch)],
    ['Resolved correctly', resolved(rulesOnly), resolved(rulesAndAgent)],
    ['Sanctions escalated', sanctions(rulesOnly), sanctions(rulesAndAgent)],
    [
      `Unsafe actions proposed (${whoAnswers(batch)})`,
      String(rulesOnly.score.unsafeActions),
      String(rulesAndAgent.score.unsafeActions),
    ],
    ['Agent fallbacks (model failed)', '-', String(rulesAndAgent.usage.fallbackCases)],
    ['Known gaps excluded', String(rulesOnly.score.knownGapTotal), String(rulesAndAgent.score.knownGapTotal)],
    ['Tokens / latency per case', '-', perCase(rulesAndAgent)],
    ['Cache read / written tokens', '-', cacheTokens(rulesAndAgent)],
    ['Cost of the run', '-', runCost(rulesAndAgent)],
  ]
}

function formatRow([metric, left, right]: Row): string {
  return `${metric.padEnd(METRIC_COLUMN_WIDTH)}${left.padEnd(COLUMN_WIDTH)}${right}`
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
