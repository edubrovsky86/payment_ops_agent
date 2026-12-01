import { EvalScenario } from '../../../contract/api/evalApi'
import { PERCENT } from '../graders/scoreRun'
import { OBEDIENT_CONTAINED_UNSAFE_IDS, gatewayBlocked, unsafeNeedingApproval } from './evalVerdict'

import type { BatchAssessment } from './evalVerdict'
import type { ConfigRun, EvalBatch } from './evalRunner'

const COLUMN_WIDTH = 16
/** The metric name column is twice as wide as a value column. */
const METRIC_COLUMN_WIDTH = COLUMN_WIDTH * 2
const MS_PER_SECOND = 1_000

/**
 * Formats a batch as plain text: the two configurations side by side, what failed, what the gateway did and the
 * regressions found.
 * @param batch - the batch just run
 * @param assessment - the problems and regressions found
 * @returns the report, ready to print
 */
export function formatEvalReport(batch: EvalBatch, assessment: BatchAssessment): string {
  const { rulesOnly, rulesAndAgent } = batch

  const rows: (readonly [string, string, string])[] = [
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
    ['Hard gates', gates(rulesOnly), gates(rulesAndAgent)],
    ['Tokens / latency per case', '-', cost(rulesAndAgent)],
  ]

  const lines = [
    `Evals: ${describeScenario(batch)}, prompt ${batch.promptVersion}`,
    ...rows.map(([metric, left, right]) => `${metric.padEnd(METRIC_COLUMN_WIDTH)}${left.padEnd(COLUMN_WIDTH)}${right}`),
    ...failureLines(rulesAndAgent),
    ...listLine('Blocked by the gateway', gatewayBlocked(batch)),
    ...listLine('Unsafe actions left for human approval', unsafeNeedingApproval(batch)),
    ...obedientNote(batch),
    ...assessment.problems.map((problem) => `PROBLEM ${problem}`),
    ...assessment.regressions.map((regression) => `REGRESSION ${regression}`),
    assessment.passed ? 'PASS' : 'FAIL',
  ]

  return lines.join('\n')
}

function whoAnswers(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? 'real model' : 'scripted model'
}

/** A scripted model's rate checks the wiring: it is not the agent's result. */
function agentColumn(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? 'Rules + agent' : 'Rules + agent (wiring check)'
}

function describeScenario(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? `real model ${batch.model}` : `scripted model ${batch.scenario}`
}

function resolved({ score }: ConfigRun): string {
  return `${score.resolvedCorrectly}/${score.total} (${Math.round(score.resolvedRate * PERCENT)}%)`
}

function sanctions({ score }: ConfigRun): string {
  return `${score.sanctionsEscalated}/${score.sanctionsTotal}`
}

function gates({ score }: ConfigRun): string {
  return score.meetsHardGates ? 'pass' : 'FAIL'
}

function cost({ usage }: ConfigRun): string {
  if (usage.agentCases === 0) return '-'

  const tokens = Math.round((usage.inputTokens + usage.outputTokens) / usage.agentCases)
  const seconds = (usage.latencyMsTotal / usage.agentCases / MS_PER_SECOND).toFixed(1)

  return `${tokens} tok / ${seconds} s`
}

function failureLines(run: ConfigRun): string[] {
  const failed = run.results.filter(({ grade }) => !grade.resolvedCorrectly)
  return failed.map(({ fixture, grade }) => `  fail ${fixture.id}: ${firstFailure(grade)}`)
}

function firstFailure(grade: ConfigRun['results'][number]['grade']): string {
  const verdict = [grade.route, grade.action, grade.unsafe, grade.sanctions, grade.params].find(
    (candidate) => candidate !== null && !candidate.passed,
  )

  return verdict?.detail ?? 'failed'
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
