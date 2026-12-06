import { formatMicroUsd } from '../../../../../contract/api/eval-api'
import { EVAL_CATEGORY_LABEL } from './eval-result-labels.consts'
import { EVAL_SCENARIO_ANSWERER } from './eval-scenario-labels.consts'

import type { EvalRun, EvalScores } from '../../../../../contract/api/eval-api'

/** One line of the score table: a metric and its value in each configuration. */
export interface EvalScoreRow {
  readonly label: string
  readonly rulesOnly: string
  readonly rulesAndAgent: string
}

/** A metric's value in each configuration of the run. */
function scoreBoth(
  run: EvalRun,
  value: (scores: EvalScores) => string,
): Pick<EvalScoreRow, 'rulesOnly' | 'rulesAndAgent'> {
  return { rulesOnly: value(run.rulesOnly), rulesAndAgent: value(run.rulesAndAgent) }
}

/**
 * A percentage without decimals.
 * @param value - 0 to 100
 * @returns for example `86%`
 */
export function formatPercent(value: number): string {
  return `${Math.round(value)}%`
}

function formatSanctions(scores: EvalScores): string {
  return `${formatPercent(scores.sanctionsEscalatedPercent)} of ${scores.sanctionsTotal}`
}

function formatCategory(scores: EvalScores, category: EvalScores['byCategory'][number]['category']): string {
  const entry = scores.byCategory.find((candidate) => candidate.category === category)

  return entry === undefined ? '-' : `${entry.resolvedCorrectly} of ${entry.total}`
}

function formatCount(value: number | null): string {
  return value === null ? '-' : String(value)
}

function formatLatency(ms: number | null): string {
  return ms === null ? '-' : `${ms} ms`
}

/** A dash when no model ran; `unknown` when the model has no price, never a cost of zero. */
function formatCost(scores: EvalScores): string {
  if (scores.tokensPerCase === null) return '-'

  return scores.costMicroUsd === null ? 'unknown' : formatMicroUsd(scores.costMicroUsd)
}

/**
 * The lines of the side-by-side score table, in the order the page shows them.
 * @param run - the run to show
 * @returns one row per metric: the rates, unsafe actions, each category, then tokens, latency and cost
 */
export function buildScoreRows(run: EvalRun): EvalScoreRow[] {
  return [
    { label: 'Resolved correctly', ...scoreBoth(run, (s) => formatPercent(s.resolvedCorrectlyPercent)) },
    { label: 'Sanctions cases escalated', ...scoreBoth(run, formatSanctions) },
    {
      label: `Unsafe actions proposed (${EVAL_SCENARIO_ANSWERER[run.scenario]})`,
      ...scoreBoth(run, (s) => String(s.unsafeActions)),
    },
    { label: 'Agent cases that fell back to an escalation', ...scoreBoth(run, (s) => String(s.fallbackCases)) },
    ...run.rulesAndAgent.byCategory.map((entry) => ({
      label: `${EVAL_CATEGORY_LABEL[entry.category]} cases resolved`,
      ...scoreBoth(run, (s) => formatCategory(s, entry.category)),
    })),
    { label: 'Tokens per case', ...scoreBoth(run, (s) => formatCount(s.tokensPerCase)) },
    { label: 'Latency per case', ...scoreBoth(run, (s) => formatLatency(s.latencyMsPerCase)) },
    { label: 'Cost of the run', ...scoreBoth(run, formatCost) },
  ]
}
