import { describe, expect, it, vi } from 'vitest'

import { EvalService, MIN_MOCK_RUN_INTERVAL_MS } from '../eval.service'
import { EvalRunTimedOutError } from '../eval.errors'
import { ConflictError } from '../../../../contract/errors/app.errors'
import { createScriptedAgentProvider } from '../../../evals/pipeline/agent-provider'
import { runEvals } from '../../../evals/eval-runner'
import { loadEvalFixtures, loadHardEvalFixtures } from '../../../evals/fixtures/load-eval-fixtures'
import { createLogger } from '../../../logger/logger'
import { MockClock } from '../../../testing/mocks/mock-clock'
import { EvalConfig, EvalFixtureSet, EvalScenario } from '../../../../contract/api/eval-api'
import { storedResult, storedRun } from '../../../evals/__tests__/stored-eval-batches'

import type { MockEvalRunner } from '../eval.service'
import type { EvalScenario as EvalScenarioName } from '../../../../contract/api/eval-api'
import type { EvalBatch, EvalSetRuns } from '../../../evals/eval-runner'
import type { StoredEvalBatch } from '../../../evals/stored-eval-run.types'
import type { ScriptedScenario } from '../../../evals/pipeline/scripted-model/scripted-model'

/** Both fixture sets, two fixtures each, so a run stays fast. */
async function smallRuns(scenario: ScriptedScenario): Promise<EvalSetRuns> {
  const setup = {
    scenario,
    agent: createScriptedAgentProvider(scenario, { logger: createLogger('silent'), addresses: {} }),
    clock: new MockClock(),
  }

  return {
    main: await runEvals({ ...setup, fixtures: loadEvalFixtures().slice(0, 2), fixtureSet: EvalFixtureSet.Main }),
    hard: await runEvals({ ...setup, fixtures: loadHardEvalFixtures().slice(0, 2), fixtureSet: EvalFixtureSet.Hard }),
  }
}

describe('EvalService', () => {
  function service(
    overrides: {
      latestBatch?: () => Promise<StoredEvalBatch | undefined>
      runMock?: MockEvalRunner
      timeoutMs?: number
    } = {},
  ) {
    const save = vi.fn((_batch: EvalBatch, _passed: boolean) => Promise.resolve())

    const stored: StoredEvalBatch = {
      rulesOnly: storedRun(EvalConfig.RulesOnly, [storedResult()]),
      rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [storedResult()]),
    }

    const latestBatch = vi.fn((_scenario: EvalScenarioName, _fixtureSet: EvalFixtureSet) =>
      (overrides.latestBatch ?? (() => Promise.resolve(stored)))(),
    )

    const runMock = vi.fn(overrides.runMock ?? ((scenario: ScriptedScenario) => smallRuns(scenario)))

    const clock = new MockClock(new Date('2026-01-01T10:00:00.000Z'))
    const repository = { save, latestBatch, lastPassingRun: vi.fn(() => Promise.resolve(undefined)) }
    const timeoutMs = overrides.timeoutMs
    const options = timeoutMs === undefined ? { clock } : { clock, timeoutMs }

    return { service: new EvalService(repository, runMock, options), save, latestBatch, runMock, clock }
  }

  describe('latest', () => {
    it('returns null for a kind that was never run', async () => {
      const { service: empty } = service({ latestBatch: () => Promise.resolve(undefined) })

      expect(await empty.latest()).toStrictEqual({
        latestRun: null,
        injectedRun: null,
        realRun: null,
        hardRun: null,
        realHardRun: null,
      })
    })

    it('reads each scenario of the main set and the competent and real runs of the hard set once', async () => {
      const { service: reader, latestBatch } = service()

      const response = await reader.latest()

      expect(response.latestRun?.scenario).toBe('mock-competent')

      expect(latestBatch.mock.calls).toStrictEqual([
        ['mock-competent', 'main'],
        ['mock-injected-obeys', 'main'],
        ['real', 'main'],
        ['mock-competent', 'hard'],
        ['real', 'hard'],
      ])
    })
  })

  describe('runMock', () => {
    it('runs the scripted scenario, saves both fixture sets and returns the stored main run', async () => {
      const { service: runner, save, runMock, latestBatch } = service()

      const run = await runner.runMock({ scenario: EvalScenario.MockCompetent })

      expect({
        saved: save.mock.calls.map(([batch]) => batch.fixtureSet),
        hardPassed: save.mock.calls[1]?.[1],
        scenario: runMock.mock.calls[0]?.[0],
        read: latestBatch.mock.calls,
        ranAt: run.ranAt,
      }).toStrictEqual({
        saved: ['main', 'hard'],
        hardPassed: false,
        scenario: 'mock-competent',
        read: [['mock-competent', 'main']],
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

          return smallRuns(scenario)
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
