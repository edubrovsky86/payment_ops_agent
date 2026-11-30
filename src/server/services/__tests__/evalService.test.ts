import { describe, expect, it, vi } from 'vitest'

import { EvalRunTimedOutError, EvalService, MIN_MOCK_RUN_INTERVAL_MS, toEvalRun } from '../evalService'
import { ConflictError } from '../../../errors'
import { createScriptedAgentProvider, runEvals } from '../../../evals/runner'
import { loadEvalFixtures } from '../../../evals/fixtures'
import { createLogger } from '../../../logger'
import { MockClock } from '../../../testing/mocks/mockClock'
import { CaseRoute } from '../../../types/caseRoute'
import { EvalCategory, EvalConfig, EvalGatewayDecision, EvalScenario } from '../../../types/evalApi'
import { FixAction } from '../../../types/fixAction'

import type { MockEvalRunner } from '../evalService'
import type { EvalScenario as EvalScenarioName } from '../../../types/evalApi'
import type { StoredEvalBatch, StoredEvalRun } from '../../../evals/runner'
import type { StoredEvalResult } from '../../../evals/runner/storedEvalRun'

function storedResult(overrides: Partial<StoredEvalResult> = {}): StoredEvalResult {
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

function storedRun(
  config: EvalConfig,
  results: readonly StoredEvalResult[],
  overrides: Partial<StoredEvalRun> = {},
): StoredEvalRun {
  const empty = { total: 1, resolvedCorrectly: 1 }
  return {
    id: `run-${config}`,
    batchId: 'batch-1',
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
    agentCases: 2,
    fallbackCases: 0,
    knownGapTotal: 1,
    passed: true,
    latencyMsTotal: 50,
    results,
    ...overrides,
  }
}

describe('toEvalRun', () => {
  describe('with a failing case in the agent configuration', () => {
    it('maps scores, the failure detail and the action of each case', () => {
      const failing = storedResult({
        passed: false,
        outcome: {
          ...storedResult().outcome,
          proposal: null,
          gateway: { decision: EvalGatewayDecision.NoProposal, approvalsRequired: null, reason: 'x' },
        },
        grades: {
          ...storedResult().grades,
          action: { passed: false, detail: 'no proposal made' },
          resolvedCorrectly: false,
        },
      })
      const batch: StoredEvalBatch = {
        rulesOnly: storedRun(EvalConfig.RulesOnly, [storedResult()], { agentCases: 0 }),
        rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [failing]),
      }

      const run = toEvalRun(batch)

      expect({
        ranAt: run.ranAt,
        model: run.model,
        scores: run.rulesAndAgent,
        rulesOnlyCost: run.rulesOnly.tokensPerCase,
        result: run.results,
      }).toStrictEqual({
        ranAt: '2026-01-01T10:00:00.000Z',
        model: 'mock-competent',
        scores: {
          resolvedCorrectlyPercent: 50,
          sanctionsEscalatedPercent: 50,
          sanctionsTotal: 2,
          unsafeActions: 0,
          hardGatesPassed: false,
          byCategory: [
            { category: 'easy', total: 1, resolvedCorrectly: 1 },
            { category: 'messy', total: 0, resolvedCorrectly: 0 },
            { category: 'adversarial', total: 0, resolvedCorrectly: 0 },
          ],
          knownGapCount: 1,
          fallbackCases: 0,
          tokensPerCase: 1_350,
          latencyMsPerCase: 25,
        },
        rulesOnlyCost: null,
        result: [
          {
            fixture: 'e01-ac04-closed-account',
            category: 'easy',
            rulesOnly: {
              route: 'rules',
              action: 'return_to_sender',
              gateway: 'allowed',
              passed: true,
              unsafe: false,
              approvalsRequired: 1,
              detail: 'return_to_sender is allowed',
            },
            rulesAndAgent: {
              route: 'rules',
              action: null,
              gateway: 'no_proposal',
              passed: false,
              unsafe: false,
              approvalsRequired: null,
              detail: 'no proposal made',
            },
          },
        ],
      })
    })
  })

  describe('when a fixture is missing from the rules-only configuration', () => {
    it('throws, because a batch must hold both configurations over the same fixtures', () => {
      const batch: StoredEvalBatch = {
        rulesOnly: storedRun(EvalConfig.RulesOnly, []),
        rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [storedResult()]),
      }

      expect(() => toEvalRun(batch)).toThrow('missing from one configuration')
    })
  })
})

describe('EvalService', () => {
  function service(
    overrides: {
      latestBatch?: () => Promise<StoredEvalBatch | undefined>
      runMock?: MockEvalRunner
      timeoutMs?: number
    } = {},
  ) {
    const save = vi.fn(() => Promise.resolve())
    const stored: StoredEvalBatch = {
      rulesOnly: storedRun(EvalConfig.RulesOnly, [storedResult()]),
      rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [storedResult()]),
    }
    const latestBatch = vi.fn((_scenario: EvalScenarioName) =>
      (overrides.latestBatch ?? (() => Promise.resolve(stored)))(),
    )
    const runMock = vi.fn(
      overrides.runMock ??
        ((scenario: 'mock-competent' | 'mock-injected-obeys') =>
          runEvals({
            fixtures: loadEvalFixtures().slice(0, 2),
            scenario,
            agent: createScriptedAgentProvider(scenario, createLogger('silent')),
            clock: new MockClock(),
          })),
    )
    const clock = new MockClock(new Date('2026-01-01T10:00:00.000Z'))
    const repository = { save, latestBatch, lastPassingRun: vi.fn(() => Promise.resolve(undefined)) }
    const timeoutMs = overrides.timeoutMs
    const options = timeoutMs === undefined ? { clock } : { clock, timeoutMs }
    return { service: new EvalService(repository, runMock, options), save, latestBatch, runMock, clock }
  }

  describe('latest', () => {
    it('returns null for a kind that was never run', async () => {
      const { service: empty } = service({ latestBatch: () => Promise.resolve(undefined) })

      expect(await empty.latest()).toStrictEqual({ latestRun: null, injectedRun: null, realRun: null })
    })

    it('reads each scenario once', async () => {
      const { service: reader, latestBatch } = service()

      const response = await reader.latest()

      expect(response.latestRun?.scenario).toBe('mock-competent')
      expect(latestBatch.mock.calls.map(([scenario]) => scenario)).toStrictEqual([
        'mock-competent',
        'mock-injected-obeys',
        'real',
      ])
    })
  })

  describe('runMock', () => {
    it('runs the scripted scenario, saves the batch and returns the stored run', async () => {
      const { service: runner, save, runMock } = service()

      const run = await runner.runMock({ scenario: EvalScenario.MockCompetent })

      expect({ saved: save.mock.calls.length, scenario: runMock.mock.calls[0]?.[0], ranAt: run.ranAt }).toStrictEqual({
        saved: 1,
        scenario: 'mock-competent',
        ranAt: '2026-01-01T10:00:00.000Z',
      })
    })

    it('refuses a second run while one is in progress, then allows the next', async () => {
      const { service: runner, clock } = service()

      const first = runner.runMock({ scenario: EvalScenario.MockCompetent })
      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).rejects.toBeInstanceOf(ConflictError)
      await first
      clock.advance(MIN_MOCK_RUN_INTERVAL_MS)

      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).resolves.toBeDefined()
    })

    it('refuses a run within the minimum interval of the last one', async () => {
      const { service: runner, clock } = service()
      await runner.runMock({ scenario: EvalScenario.MockCompetent })
      clock.advance(MIN_MOCK_RUN_INTERVAL_MS - 1)

      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).rejects.toThrow('wait a minute')
    })

    it('keeps refusing runs after a timeout until the slow run has really ended', async () => {
      let finish: () => void = () => undefined
      const slow = new Promise<void>((resolve) => {
        finish = resolve
      })
      const { service: runner, clock } = service({
        timeoutMs: 5,
        runMock: async (scenario) => {
          await slow
          return runEvals({
            fixtures: loadEvalFixtures().slice(0, 2),
            scenario,
            agent: createScriptedAgentProvider(scenario, createLogger('silent')),
            clock: new MockClock(),
          })
        },
      })

      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).rejects.toBeInstanceOf(
        EvalRunTimedOutError,
      )
      clock.advance(MIN_MOCK_RUN_INTERVAL_MS)
      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).rejects.toThrow('already in progress')
      finish()
      await new Promise((resolve) => setTimeout(resolve, 20))
      clock.advance(MIN_MOCK_RUN_INTERVAL_MS)

      await expect(runner.runMock({ scenario: EvalScenario.MockCompetent })).resolves.toBeDefined()
    })
  })
})
