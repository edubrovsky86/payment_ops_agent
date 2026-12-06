import { EvalScenario, formatMicroUsd } from '../../../contract/api/eval-api'
import { PERCENT } from '../graders/score-run'

import type { ConfigRun, EvalBatch } from '../eval-runner'

const COLUMN_WIDTH = 16

/** The metric name column is twice as wide as a value column. */
const METRIC_COLUMN_WIDTH = COLUMN_WIDTH * 2

const MS_PER_SECOND = 1_000

type Row = readonly [string, string, string]

/** A scripted model's rate checks the wiring: it is not the agent's result. */
function agentColumn(batch: EvalBatch): string {
  return batch.scenario === EvalScenario.Real ? 'Rules + agent' : 'Rules + agent (wiring check)'
}

export function resolved({ score }: ConfigRun): string {
  return `${score.resolvedCorrectly}/${score.total} (${Math.round(score.resolvedRate * PERCENT)}%)`
}

export function sanctions({ score }: ConfigRun): string {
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

export function scoreRows(batch: EvalBatch): Row[] {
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

export function formatRow([metric, left, right]: Row): string {
  return `${metric.padEnd(METRIC_COLUMN_WIDTH)}${left.padEnd(COLUMN_WIDTH)}${right}`
}
