import { describe, expect, it, vi } from 'vitest'

import { EvalService, MIN_MOCK_RUN_INTERVAL_MS } from '../evalService'
import { EvalRunTimedOutError } from '../evalRunTimeout'
import { ConflictError } from '../../../errors'
import { createScriptedAgentProvider, runEvals } from '../../../evals/runner'
import { loadEvalFixtures } from '../../../evals/fixtures/loadEvalFixtures'
import { createLogger } from '../../../logger'
import { MockClock } from '../../../testing/mocks/mockClock'
import { EvalConfig, EvalScenario } from '../../../../contract/api/evalApi'
import { storedResult, storedRun } from './storedEvalBatches'

import type { MockEvalRunner } from '../evalService'
import type { EvalScenario as EvalScenarioName } from '../../../../contract/api/evalApi'
import type { StoredEvalBatch } from '../../../evals/runner'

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
