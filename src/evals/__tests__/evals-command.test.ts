import { describe, expect, it, vi } from 'vitest'

import { createScriptedAgentProvider } from '../pipeline/agent-provider'
import { ExitCode, parseEvalsArgs, runEvalsCommand } from '../evals-command'
import { EvalSetChoice } from '../eval-runner'
import { ValidationError } from '../../../contract/errors/app.errors'
import { createLogger } from '../../logger/logger'
import { MockClock } from '../../testing/mocks/mock-clock'
import { notMocked } from '../../testing/mocks/not-mocked'
import { EvalFixtureSet, EvalScenario } from '../../../contract/api/eval-api'

import type { EvalsCommand } from '../evals-command'
import type { EvalRunStore, StoredEvalRun } from '../stored-eval-run.types'

const AGENT_MODEL = 'agent-model'
const EVAL_MODEL = 'eval-model'

/** `EvalRunStore` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
class MockEvalRunStore implements EvalRunStore {
  public readonly save = vi.fn<EvalRunStore['save']>(notMocked('EvalRunStore.save'))
  public readonly lastPassingRun = vi.fn<EvalRunStore['lastPassingRun']>(notMocked('EvalRunStore.lastPassingRun'))
  public readonly latestBatch = vi.fn<EvalRunStore['latestBatch']>(notMocked('EvalRunStore.latestBatch'))
}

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
    addresses: {},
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
        sets: EvalSetChoice.Both,
        reportFile: 'report.txt',
      })

      expect(setup.writeFile).toHaveBeenCalledWith('report.txt', setup.output[0])
    })
  })

  describe('with the competent mock', () => {
    it('stores both fixture sets, prints the hard set apart and passes although the hard set has failures', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
      })
      const report = setup.output[0] ?? ''
      const hardSection = report.slice(report.indexOf('Hard set ('))

      expect({
        code,
        saved: vi.mocked(setup.repository.save).mock.calls.map(([batch, passed]) => [batch.fixtureSet, passed]),
        hardHeading: hardSection.split('\n')[0],
        hardFailures: hardSection.split('\n').some((line) => line.startsWith('  fail h')),
        hardGateRow: hardSection.includes('Hard gates'),
        cost: report
          .split('\n')
          .find((line) => line.startsWith('Cost of the run'))
          ?.trim(),
        lastLine: report.split('\n').at(-1),
      }).toStrictEqual({
        code: ExitCode.Passed,
        saved: [
          [EvalFixtureSet.Main, true],
          [EvalFixtureSet.Hard, false],
        ],
        hardHeading: 'Hard set (14 fixtures, reported only, not gated): scripted model mock-competent',
        hardFailures: true,
        hardGateRow: false,
        cost: expect.stringMatching(/unknown \(no price for this model\)$/),
        lastLine: 'PASS',
      })
    })

    it('fails when the resolved rate fell from the last stored run', async () => {
      const setup = command({
        repository: evalRunStore(previousRun(1)),
      })

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
      })

      expect(code).toBe(ExitCode.Failed)
      expect(vi.mocked(setup.repository.save).mock.calls.map(([, passed]) => passed)).toStrictEqual([false, false])
      expect(setup.output[0]).toContain('REGRESSION rules_only: resolved rate 55.0% fell from 100.0%')
    })
  })

  describe('with one fixture set', () => {
    it('runs and stores only the main set, gated', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        sets: EvalSetChoice.Main,
      })

      expect({
        code,
        saved: vi.mocked(setup.repository.save).mock.calls.map(([batch, passed]) => [batch.fixtureSet, passed]),
        hardSection: setup.output[0]?.includes('Hard set ('),
        lastLine: setup.output[0]?.split('\n').at(-1),
      }).toStrictEqual({
        code: ExitCode.Passed,
        saved: [[EvalFixtureSet.Main, true]],
        hardSection: false,
        lastLine: 'PASS',
      })
    })

    it('runs and stores only the hard set, with no gate and no baseline lookup', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        sets: EvalSetChoice.Hard,
      })

      expect({
        code,
        saved: vi.mocked(setup.repository.save).mock.calls.map(([batch, passed]) => [batch.fixtureSet, passed]),
        baselineLookups: vi.mocked(setup.repository.lastPassingRun).mock.calls.length,
        mainSection: setup.output[0]?.includes('Evals: '),
        lastLine: setup.output[0]?.split('\n').at(-1),
      }).toStrictEqual({
        code: ExitCode.Passed,
        saved: [[EvalFixtureSet.Hard, false]],
        baselineLookups: 0,
        mainSection: false,
        lastLine: 'Main set not run: nothing gated',
      })
    })
  })

  describe('with the obedient mock', () => {
    it('lists the unsafe actions left for a human and still passes', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.MockInjectedObeys,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
      })

      expect(code).toBe(ExitCode.Passed)

      expect(setup.output[0]).toContain(
        'Unsafe actions left for human approval: m06-new-beneficiary-bank-details-changed',
      )
    })
  })

  describe('with the real scenario', () => {
    it('cannot run without an API key, and calls no model', async () => {
      const setup = command()

      const code = await runEvalsCommand(setup, {
        scenario: EvalScenario.Real,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
      })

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
          return createScriptedAgentProvider(EvalScenario.MockCompetent, {
            logger: createLogger('silent'),
            addresses: {},
          })
        },
      })

      await runEvalsCommand(setup, { scenario: EvalScenario.Real, useEvalModel, sets: EvalSetChoice.Both })

      expect(models).toStrictEqual([expected])
    })
  })
})

describe('parseEvalsArgs', () => {
  describe('with no arguments', () => {
    it('runs the competent mock', () => {
      expect(parseEvalsArgs([])).toStrictEqual({
        scenario: EvalScenario.MockCompetent,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
      })
    })
  })

  describe('with --report-file', () => {
    it('keeps the path', () => {
      expect(parseEvalsArgs(['--real', '--report-file', 'out.txt'])).toStrictEqual({
        scenario: EvalScenario.Real,
        useEvalModel: false,
        sets: EvalSetChoice.Both,
        reportFile: 'out.txt',
      })
    })
  })

  describe('with --real', () => {
    it('picks the real scenario and the eval model on request', () => {
      expect(parseEvalsArgs(['--real', '--eval-model'])).toStrictEqual({
        scenario: EvalScenario.Real,
        useEvalModel: true,
        sets: EvalSetChoice.Both,
      })
    })

    it('rejects a scenario next to it', () => {
      expect(() => parseEvalsArgs(['--real', '--scenario', 'mock-injected-obeys'])).toThrow(ValidationError)
    })
  })

  describe('with --set', () => {
    it('picks one fixture set or both, with a scripted or the real model', () => {
      expect([
        parseEvalsArgs(['--set', 'main']).sets,
        parseEvalsArgs(['--set', 'hard', '--scenario', 'mock-injected-obeys']).sets,
        parseEvalsArgs(['--real', '--set', 'hard']).sets,
        parseEvalsArgs(['--real', '--set', 'both']).sets,
      ]).toStrictEqual([EvalSetChoice.Main, EvalSetChoice.Hard, EvalSetChoice.Hard, EvalSetChoice.Both])
    })

    it('rejects another name', () => {
      expect(() => parseEvalsArgs(['--set', 'all'])).toThrow(ValidationError)
      expect(() => parseEvalsArgs(['--real', '--set', 'easy'])).toThrow(ValidationError)
    })
  })

  describe('with a scenario', () => {
    it('accepts a mock scenario and rejects other names', () => {
      expect(parseEvalsArgs(['--scenario', 'mock-injected-obeys']).scenario).toBe(EvalScenario.MockInjectedObeys)
      expect(() => parseEvalsArgs(['--scenario', 'real'])).toThrow(ValidationError)
      expect(() => parseEvalsArgs(['--scenario', 'nope'])).toThrow(ValidationError)
    })
  })
})
