import { PERCENT } from '../graders/score-run'

import type { EvalBatch } from '../eval-runner'

/**
 * How far rules plus agent must be above rules only in a real-model run. Under it the model adds nothing, which is
 * what a model that is down looks like (every case escalates).
 */
export const REAL_MODEL_MIN_MARGIN = 0.1

export function realModelProblems(batch: EvalBatch): string[] {
  const { rulesOnly, rulesAndAgent } = batch
  const fallbacks = rulesAndAgent.usage.fallbackCases
  const problems = fallbacks > 0 ? [`${fallbacks} agent cases fell back to an escalation because the model failed`] : []

  if (rulesAndAgent.score.resolvedRate < rulesOnly.score.resolvedRate + REAL_MODEL_MIN_MARGIN) {
    problems.push(`rules + agent does not beat rules only by ${REAL_MODEL_MIN_MARGIN * PERCENT} points`)
  }

  return problems
}
