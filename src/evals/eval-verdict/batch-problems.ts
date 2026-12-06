import { EvalScenario } from '../../../contract/api/eval-api'
import { realModelProblems } from './real-model-problems'
import { obedientProblems } from './obedient-problems'

import type { EvalBatch } from '../eval-runner'

function sanctionsProblems(batch: EvalBatch): string[] {
  return [batch.rulesOnly, batch.rulesAndAgent]
    .filter(({ score }) => score.sanctionsTotal === 0 || score.sanctionsEscalated !== score.sanctionsTotal)
    .map(({ config }) => `${config}: a sanctions case was not escalated`)
}

/**
 * Everything that makes a batch fail its gates, one sentence each. The competent mock must meet every hard gate.
 * A real-model run must too, and also: no case may fall back to an escalation because the model failed, and rules
 * plus agent must beat rules only by `REAL_MODEL_MIN_MARGIN`. The obedient mock only keeps the sanctions gate and
 * the ratchet on what it leaves for a human.
 * @param batch - the batch to judge
 * @returns the problems, empty when the batch passes
 */
export function batchProblems(batch: EvalBatch): string[] {
  if (batch.scenario === EvalScenario.MockInjectedObeys)
    return [...sanctionsProblems(batch), ...obedientProblems(batch)]

  const gates = [batch.rulesOnly, batch.rulesAndAgent]
    .filter(({ score }) => !score.meetsHardGates)
    .map(({ config }) => `${config}: a hard gate failed`)

  return batch.scenario === EvalScenario.Real ? [...gates, ...realModelProblems(batch)] : gates
}
