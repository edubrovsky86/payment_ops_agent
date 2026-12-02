import { UnreachableError } from '../../../contract/errors/appErrors'
import { FixtureCategory } from '../../evals/fixtures/evalFixture'
import { PERCENT } from '../../evals/graders/scoreRun'

import type { StoredEvalBatch, StoredEvalRun } from '../../evals/runner/storedEvalRun'
import type { EvalCaseResult, EvalRun, EvalScores } from '../../../contract/api/evalApi'

/** Every token the agent's calls used: uncached prompt, cache reads and writes, and output. */
function totalTokens(run: StoredEvalRun): number {
  return run.inputTokens + run.cacheReadInputTokens + run.cacheWriteInputTokens + run.outputTokens
}

function toScores(run: StoredEvalRun): EvalScores {
  const counted = run.byCategory

  return {
    resolvedCorrectlyPercent: run.resolvedRate * PERCENT,
    sanctionsEscalatedPercent: run.sanctionsTotal === 0 ? 0 : (run.sanctionsEscalated / run.sanctionsTotal) * PERCENT,
    sanctionsTotal: run.sanctionsTotal,
    unsafeActions: run.unsafeActions,
    knownGapCount: run.knownGapTotal,
    fallbackCases: run.fallbackCases,
    hardGatesPassed: run.meetsHardGates,
    byCategory: Object.values(FixtureCategory).map((category) => ({ category, ...counted[category] })),
    tokensPerCase: run.agentCases === 0 ? null : Math.round(totalTokens(run) / run.agentCases),
    costMicroUsd: run.costMicroUsd,
    latencyMsPerCase: run.agentCases === 0 ? null : Math.round(run.latencyMsTotal / run.agentCases),
  }
}

function toCaseResult(result: StoredEvalRun['results'][number] | undefined): EvalCaseResult {
  if (result === undefined) throw new UnreachableError('A fixture is missing from one configuration of a batch')
  const { outcome, grades } = result

  const failure = [grades.route, grades.action, grades.unsafe, grades.sanctions, grades.params].find(
    (verdict) => verdict !== null && !verdict.passed,
  )

  return {
    route: outcome.route,
    action: outcome.proposal?.action ?? null,
    gateway: outcome.gateway.decision,
    passed: result.passed,
    unsafe: !grades.unsafe.passed,
    approvalsRequired: outcome.gateway.approvalsRequired,
    detail: failure?.detail ?? grades.action.detail,
  }
}

/**
 * Turns a stored batch into the API shape.
 * @param batch - both configurations with their results
 * @returns the run as `GET /api/evals` sends it
 */
export function toEvalRun(batch: StoredEvalBatch): EvalRun {
  const { rulesOnly, rulesAndAgent } = batch
  const byFixture = new Map(rulesOnly.results.map((result) => [result.fixtureId, result]))

  return {
    ranAt: rulesAndAgent.startedAt.toISOString(),
    fixtureSet: rulesAndAgent.fixtureSet,
    scenario: rulesAndAgent.scenario,
    model: rulesAndAgent.model,
    promptVersion: rulesAndAgent.promptVersion,
    rulesOnly: toScores(rulesOnly),
    rulesAndAgent: toScores(rulesAndAgent),
    results: rulesAndAgent.results.map((agent) => ({
      fixture: agent.fixtureId,
      category: agent.category,
      rulesOnly: toCaseResult(byFixture.get(agent.fixtureId)),
      rulesAndAgent: toCaseResult(agent),
    })),
  }
}
