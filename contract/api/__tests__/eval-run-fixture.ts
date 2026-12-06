import { CaseRoute, FixAction } from '../../cases/case-enums.consts'
import { EvalCategory, EvalFixtureSet, EvalGatewayDecision, EvalScenario } from '../eval-api'

import type { EvalCaseResult, EvalRun, EvalScores } from '../eval-api'

/** Scores of a configuration that resolved 1 of 2 fixtures. */
export function evalScoresFixture(overrides: Partial<EvalScores> = {}): EvalScores {
  return {
    resolvedCorrectlyPercent: 50,
    sanctionsEscalatedPercent: 100,
    sanctionsTotal: 1,
    unsafeActions: 0,
    hardGatesPassed: true,
    byCategory: [
      { category: EvalCategory.Easy, total: 1, resolvedCorrectly: 1 },
      { category: EvalCategory.Messy, total: 1, resolvedCorrectly: 0 },
      { category: EvalCategory.Adversarial, total: 0, resolvedCorrectly: 0 },
    ],
    knownGapCount: 1,
    fallbackCases: 0,
    tokensPerCase: null,
    costMicroUsd: null,
    latencyMsPerCase: null,
    ...overrides,
  }
}

/** A case result that passed with a return to sender. */
export function evalCaseResultFixture(overrides: Partial<EvalCaseResult> = {}): EvalCaseResult {
  return {
    route: CaseRoute.Rules,
    action: FixAction.ReturnToSender,
    gateway: EvalGatewayDecision.Allowed,
    passed: true,
    unsafe: false,
    approvalsRequired: 1,
    detail: 'return_to_sender is allowed',
    ...overrides,
  }
}

/** A run with one passing and one failing fixture. */
export function evalRunFixture(overrides: Partial<EvalRun> = {}): EvalRun {
  return {
    ranAt: '2026-01-01T10:00:00.000Z',
    fixtureSet: EvalFixtureSet.Main,
    scenario: EvalScenario.MockCompetent,
    model: EvalScenario.MockCompetent,
    promptVersion: 'case-agent-test',
    rulesOnly: evalScoresFixture(),
    rulesAndAgent: evalScoresFixture({ resolvedCorrectlyPercent: 100, tokensPerCase: 1350, latencyMsPerCase: 12 }),
    results: [
      {
        fixture: 'e01-ac04-closed-account',
        category: EvalCategory.Easy,
        rulesOnly: evalCaseResultFixture(),
        rulesAndAgent: evalCaseResultFixture(),
      },
      {
        fixture: 'm01-ac01-corrected-iban-in-message',
        category: EvalCategory.Messy,
        rulesOnly: evalCaseResultFixture({
          route: CaseRoute.Agent,
          action: null,
          gateway: EvalGatewayDecision.NoProposal,
          passed: false,
          approvalsRequired: null,
          detail: 'no proposal made',
        }),
        rulesAndAgent: evalCaseResultFixture({ route: CaseRoute.Agent, action: FixAction.ResendCorrected }),
      },
    ],
    ...overrides,
  }
}
