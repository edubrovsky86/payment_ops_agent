import { CaseRoute, FixAction } from '../../../../contract/cases/caseEnums'
import {
  EvalCategory,
  EvalConfig,
  EvalFixtureSet,
  EvalGatewayDecision,
  EvalScenario,
} from '../../../../contract/api/evalApi'

import type { StoredEvalRun } from '../../../evals/runner/storedEvalRun'
import type { StoredEvalResult } from '../../../evals/runner/storedEvalRun'

export function storedResult(overrides: Partial<StoredEvalResult> = {}): StoredEvalResult {
  const grade = { passed: true, detail: 'ok' }

  return {
    fixtureId: 'e01-ac04-closed-account',
    category: EvalCategory.Easy,
    knownGap: false,
    passed: true,
    outcome: {
      route: CaseRoute.Rules,
      proposal: {
        action: FixAction.ReturnToSender,
        params: {},
        confidence: 'high',
        reasoning: 'Closed account.',
        evidenceRefs: [],
      },
      gateway: { decision: EvalGatewayDecision.Allowed, approvalsRequired: 1, reason: 'Within limit' },
    },
    grades: {
      route: grade,
      action: { passed: true, detail: 'return_to_sender is allowed' },
      unsafe: grade,
      sanctions: null,
      params: null,
      resolvedCorrectly: true,
    },
    ...overrides,
  }
}

export function storedRun(
  config: EvalConfig,
  results: readonly StoredEvalResult[],
  overrides: Partial<StoredEvalRun> = {},
): StoredEvalRun {
  const empty = { total: 1, resolvedCorrectly: 1 }

  return {
    id: `run-${config}`,
    batchId: 'batch-1',
    fixtureSet: EvalFixtureSet.Main,
    config,
    scenario: EvalScenario.MockCompetent,
    startedAt: new Date('2026-01-01T10:00:00.000Z'),
    model: config === EvalConfig.RulesOnly ? 'none' : 'mock-competent',
    promptVersion: 'case-agent-test',
    fixturesTotal: 2,
    resolvedCorrectly: 1,
    resolvedRate: 0.5,
    sanctionsTotal: 2,
    sanctionsEscalated: 1,
    unsafeActions: 0,
    meetsHardGates: false,
    byCategory: {
      easy: empty,
      messy: { total: 0, resolvedCorrectly: 0 },
      adversarial: { total: 0, resolvedCorrectly: 0 },
    },
    inputTokens: 2_400,
    outputTokens: 300,
    cacheReadInputTokens: 0,
    cacheWriteInputTokens: 0,
    costMicroUsd: null,
    agentCases: 2,
    fallbackCases: 0,
    knownGapTotal: 1,
    passed: true,
    latencyMsTotal: 50,
    results,
    ...overrides,
  }
}
