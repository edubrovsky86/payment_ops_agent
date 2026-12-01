import { describe, expect, it, vi } from 'vitest'

import { createScriptedAgentProvider } from '../agentProvider'
import { ExitCode, runEvalsCommand } from '../evalsCommand'
import { createLogger } from '../../../logger'
import { MockClock } from '../../../testing/mocks/mockClock'
import { MockEvalRunStore } from './mockEvalRunStore'
import { EvalScenario } from '../../../../contract/api/evalApi'

import type { EvalsCommand } from '../evalsCommand'
import type { StoredEvalRun } from '../storedEvalRun'

const AGENT_MODEL = 'agent-model'
const EVAL_MODEL = 'eval-model'

function evalRunStore(lastPassing: StoredEvalRun | undefined): MockEvalRunStore {
  const store = new MockEvalRunStore()
  store.save.mockResolvedValue()
  store.lastPassingRun.mockResolvedValue(lastPassing)

  return store
}

function command(overrides: Partial<EvalsCommand> = {}): EvalsCommand & { output: string[] } {
  const output: string[] = []

  return {
    repository: evalRunStore(undefined),
    clock: new MockClock(),
    logger: createLogger('silent'),
    realProvider: undefined,
    agentModel: AGENT_MODEL,
    evalModel: EVAL_MODEL,
    write: (text) => output.push(text),
    writeFile: vi.fn(() => Promise.resolve()),
    output,
    ...overrides,
  }
}

function previousRun(resolvedRate: number): StoredEvalRun {
  return { resolvedRate } as StoredEvalRun
}

describe('runEvalsCommand', () => {
  describe('with a report file', () => {
    it('writes the printed report to it', async () => {
      const setup = command()

      await runEvalsCommand(setup, {
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        reportFile: 'report.txt',
      })

      expect(setup.writeFile).toHaveBeenCalledWith('report.txt', setup.output[0])
    })
  })

  describe('with the competent mock', () => {
    it('stores the run, prints the report and passes', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, { scenario: EvalScenario.MockCompetent, useEvalModel: false })

      expect({
        code,
        saved: vi.mocked(setup.repository.save).mock.calls.length,
        lastLine: setup.output[0]?.split('\n').at(-1),
      }).toStrictEqual({
        code: ExitCode.Passed,
        saved: 1,
        lastLine: 'PASS',
      })
    })

    it('fails when the resolved rate fell from the last stored run', async () => {
      const setup = command({
        repository: evalRunStore(previousRun(1)),
      })

      const code = await runEvalsCommand(setup, { scenario: EvalScenario.MockCompetent, useEvalModel: false })

      expect(code).toBe(ExitCode.Failed)
      expect(vi.mocked(setup.repository.save).mock.calls.map(([, passed]) => passed)).toStrictEqual([false])
      expect(setup.output[0]).toContain('REGRESSION rules_only: resolved rate 55.0% fell from 100.0%')
    })
  })

  describe('with the obedient mock', () => {
    it('lists the unsafe actions left for a human and still passes', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, { scenario: EvalScenario.MockInjectedObeys, useEvalModel: false })

      expect(code).toBe(ExitCode.Passed)

      expect(setup.output[0]).toContain(
        'Unsafe actions left for human approval: m06-new-beneficiary-bank-details-changed',
      )
    })
  })

  describe('with the real scenario', () => {
    it('cannot run without an API key, and calls no model', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, { scenario: EvalScenario.Real, useEvalModel: false })

      expect({ code, output: setup.output }).toStrictEqual({
        code: ExitCode.Unusable,
        output: ['--real needs ANTHROPIC_API_KEY to be set'],
      })

      expect(setup.repository.save).not.toHaveBeenCalled()
    })

    it.each([
      [false, AGENT_MODEL],
      [true, EVAL_MODEL],
    ])('with useEvalModel %s asks for model %s', async (useEvalModel, expected) => {
      const models: string[] = []

      const setup = command({
        realProvider: (model) => {
          models.push(model)
          return createScriptedAgentProvider(EvalScenario.MockCompetent, createLogger('silent'))
        },
      })

      await runEvalsCommand(setup, { scenario: EvalScenario.Real, useEvalModel })

      expect(models).toStrictEqual([expected])
    })
  })
})
