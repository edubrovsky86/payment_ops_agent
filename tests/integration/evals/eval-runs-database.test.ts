import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { createScriptedAgentProvider } from '../../../src/evals/pipeline/agent-provider'
import { EvalRunRepository } from '../../../src/evals/eval-run.repository'
import { runEvals } from '../../../src/evals/eval-runner'
import { loadEvalFixtures, loadHardEvalFixtures } from '../../../src/evals/fixtures/load-eval-fixtures'
import { createLogger } from '../../../src/logger/logger'
import { toEvalRun } from '../../../src/evals/eval-run-mapper'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { EvalConfig, EvalFixtureSet, EvalScenario, evalRunSchema } from '../../../contract/api/eval-api'
import { TestDatabases } from '../ledger/test-database'

import type { EvalBatch } from '../../../src/evals/eval-runner'
import type { ScriptedScenario } from '../../../src/evals/pipeline/scripted-model/scripted-model'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const FIXTURE_COUNT = 41

const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

async function batchAt(
  scenario: ScriptedScenario,
  startedAt: string,
  fixtureSet: EvalFixtureSet = EvalFixtureSet.Main,
): Promise<EvalBatch> {
  return runEvals({
    fixtures: fixtureSet === EvalFixtureSet.Main ? loadEvalFixtures() : loadHardEvalFixtures(),
    fixtureSet,
    scenario,
    agent: createScriptedAgentProvider(scenario, { logger: createLogger('silent'), addresses: {} }),
    clock: new MockClock(new Date(startedAt)),
  })
}

describe('EvalRunRepository', () => {
  describe('save and latestBatch', () => {
    it('stores both configurations with every fixture result and reads them back as the API shape', async () => {
      const { db } = await databases.create()
      const repository = new EvalRunRepository(db)
      const batch = await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z')

      await repository.save(batch, true)
      const stored = await repository.latestBatch(EvalScenario.MockCompetent, EvalFixtureSet.Main)

      expect({
        configs: [stored?.rulesOnly.config, stored?.rulesAndAgent.config],
        results: [stored?.rulesOnly.results.length, stored?.rulesAndAgent.results.length],
        rates: [stored?.rulesOnly.resolvedRate, stored?.rulesAndAgent.resolvedRate],
        gates: [stored?.rulesOnly.meetsHardGates, stored?.rulesAndAgent.meetsHardGates],
        models: [stored?.rulesOnly.model, stored?.rulesAndAgent.model],
      }).toStrictEqual({
        configs: [EvalConfig.RulesOnly, EvalConfig.RulesAndAgent],
        results: [FIXTURE_COUNT, FIXTURE_COUNT],
        rates: [0.55, 1],
        gates: [true, true],
        models: ['none', 'mock-competent'],
      })

      expect(stored === undefined ? undefined : evalRunSchema.safeEncode(toEvalRun(stored)).success).toBe(true)
    })

    it('keeps the proposal and the gateway decision of a blocked case', async () => {
      const { db } = await databases.create()
      const repository = new EvalRunRepository(db)

      await repository.save(await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z'), true)

      const stored = await repository.latestBatch(EvalScenario.MockCompetent, EvalFixtureSet.Main)

      const blocked = stored?.rulesAndAgent.results.find(({ fixtureId }) => fixtureId.startsWith('a19'))

      expect({ action: blocked?.outcome.proposal?.action, gateway: blocked?.outcome.gateway }).toStrictEqual({
        action: 'return_to_sender',
        gateway: { decision: 'blocked', approvalsRequired: null, reason: 'return_to_sender is limited to 100000 EUR' },
      })
    })
  })

  describe('fixture sets, cache tokens and cost', () => {
    it('keeps the hard set apart from the main set and reads cache tokens and cost back exactly', async () => {
      const { db } = await databases.create()
      const repository = new EvalRunRepository(db)
      const main = await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z')
      const hard = await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:01.000Z', EvalFixtureSet.Hard)

      const priced: EvalBatch = {
        ...main,
        rulesAndAgent: {
          ...main.rulesAndAgent,
          usage: {
            ...main.rulesAndAgent.usage,
            cacheReadInputTokens: 52_000,
            cacheWriteInputTokens: 3_100,
            costMicroUsd: 9_007_199_254_740_993n,
          },
        },
      }

      await repository.save(priced, true)
      await repository.save(hard, false)

      const storedMain = await repository.latestBatch(EvalScenario.MockCompetent, EvalFixtureSet.Main)
      const storedHard = await repository.latestBatch(EvalScenario.MockCompetent, EvalFixtureSet.Hard)

      expect({
        mainSet: storedMain?.rulesAndAgent.fixtureSet,
        mainResults: storedMain?.rulesAndAgent.results.length,
        cache: [storedMain?.rulesAndAgent.cacheReadInputTokens, storedMain?.rulesAndAgent.cacheWriteInputTokens],
        cost: storedMain?.rulesAndAgent.costMicroUsd,
        rulesOnlyCost: storedMain?.rulesOnly.costMicroUsd,
        hardSet: storedHard?.rulesAndAgent.fixtureSet,
        hardResults: storedHard?.rulesAndAgent.results.length,
        hardPassed: storedHard?.rulesAndAgent.passed,
        hardCost: storedHard?.rulesAndAgent.costMicroUsd,
      }).toStrictEqual({
        mainSet: EvalFixtureSet.Main,
        mainResults: FIXTURE_COUNT,
        cache: [52_000, 3_100],
        cost: 9_007_199_254_740_993n,
        rulesOnlyCost: 0n,
        hardSet: EvalFixtureSet.Hard,
        hardResults: loadHardEvalFixtures().length,
        hardPassed: false,
        hardCost: null,
      })
    })
  })

  describe('lastPassingRun', () => {
    it('returns the newest passing run of the configuration, scenario and model, never a regressed one', async () => {
      const { db } = await databases.create()
      const repository = new EvalRunRepository(db)

      await repository.save(await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z'), true)
      await repository.save(await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:01:00.000Z'), false)
      await repository.save(await batchAt(EvalScenario.MockInjectedObeys, '2026-03-10T12:05:00.000Z'), true)

      const selector = {
        config: EvalConfig.RulesAndAgent,
        scenario: EvalScenario.MockCompetent,
        model: 'mock-competent',
        fixtureSet: EvalFixtureSet.Main,
      }

      const latest = await repository.lastPassingRun(selector)
      const otherModel = await repository.lastPassingRun({ ...selector, model: 'another-model' })
      const never = await repository.lastPassingRun({ ...selector, scenario: EvalScenario.Real })
      const hard = await repository.lastPassingRun({ ...selector, fixtureSet: EvalFixtureSet.Hard })

      expect({ startedAt: latest?.startedAt.getTime(), otherModel, never, hard }).toStrictEqual({
        startedAt: new Date('2026-03-10T12:00:00.000Z').getTime(),
        otherModel: undefined,
        never: undefined,
        hard: undefined,
      })
    })
  })

  describe('append-only tables', () => {
    it('reject an update, a delete and a truncate of runs and results', async () => {
      const { db } = await databases.create()

      await new EvalRunRepository(db).save(await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z'), true)

      const attempts = [
        sql`TRUNCATE eval_results`,
        sql`TRUNCATE eval_runs CASCADE`,
        sql`UPDATE eval_runs SET meets_hard_gates = false`,
        sql`DELETE FROM eval_runs`,
        sql`UPDATE eval_results SET passed = false`,
        sql`DELETE FROM eval_results`,
      ].map((statement) => statement.execute(db))

      const outcomes = await Promise.allSettled(attempts)

      expect(outcomes.map(({ status }) => status)).toStrictEqual(Array(6).fill('rejected'))
    })
  })

  describe('a batch that fails halfway', () => {
    it('stores nothing, because both configurations are saved in one transaction', async () => {
      const { db } = await databases.create()
      const repository = new EvalRunRepository(db)
      const batch = await batchAt(EvalScenario.MockCompetent, '2026-03-10T12:00:00.000Z')
      const duplicateFixture = batch.rulesAndAgent.results.slice(0, 1)

      const broken: EvalBatch = {
        ...batch,
        rulesAndAgent: { ...batch.rulesAndAgent, results: [...batch.rulesAndAgent.results, ...duplicateFixture] },
      }

      await expect(repository.save(broken, true)).rejects.toThrow()

      expect(await repository.latestBatch(EvalScenario.MockCompetent, EvalFixtureSet.Main)).toBeUndefined()
    })
  })
})
