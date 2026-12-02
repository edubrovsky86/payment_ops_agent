import { randomUUID } from 'node:crypto'

import { PROMPT_VERSION } from '../agent/agentPrompts'
import { addCost } from '../agent/llm/modelCost'
import { EvalConfig, EvalFixtureSet } from '../../contract/api/evalApi'
import { loadEvalFixtures, loadHardEvalFixtures } from './fixtures/loadEvalFixtures'
import { gradeFixture, scoreRun } from './graders/scoreRun'
import { FixturePipeline } from './pipeline/fixturePipeline'

import type { EvalScenario } from '../../contract/api/evalApi'
import type { Clock } from '../clock/clock'
import type { EvalFixture } from './fixtures/evalFixture'
import type { EvalScore, FixtureGrade } from './graders/scoreRun'
import type { AgentProvider } from './pipeline/agentProvider'
import type { FixtureRun, RouteDecider } from './pipeline/fixturePipeline'

/** The model name stored for the configuration that has no agent. */
export const NO_MODEL = 'none'

/** One fixture's run and grade. */
export interface FixtureResult {
  readonly fixture: EvalFixture
  readonly run: FixtureRun
  readonly grade: FixtureGrade
}

/** Model calls made in one configuration. */
export interface RunUsage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadInputTokens: number
  readonly cacheWriteInputTokens: number
  /** In millionths of a US dollar. Undefined when a call's model has no known price; 0 when no model was called. */
  readonly costMicroUsd: bigint | undefined
  readonly latencyMsTotal: number
  /** Fixtures the agent worked on. */
  readonly agentCases: number
  /** Agent cases where the model gave no usable answer. A real-model run with any fails. */
  readonly fallbackCases: number
}

/** One configuration over every fixture. */
export interface ConfigRun {
  readonly config: EvalConfig
  readonly startedAt: Date
  readonly results: readonly FixtureResult[]
  readonly score: EvalScore
  readonly usage: RunUsage
}

/** Both configurations of one invocation, over the same fixtures, with the same model. */
export interface EvalBatch {
  readonly batchId: string
  readonly fixtureSet: EvalFixtureSet
  readonly scenario: EvalScenario
  /** The model of the agent configuration. The rules-only configuration has none. */
  readonly model: string
  readonly promptVersion: string
  readonly rulesOnly: ConfigRun
  readonly rulesAndAgent: ConfigRun
}

/** Fixtures a real-model run works on at once. Few, so a run stays inside the provider's rate limits. */
export const REAL_MODEL_CONCURRENCY = 4

/** What a run needs. */
export interface EvalRunnerSetup {
  readonly fixtures: readonly EvalFixture[]
  readonly fixtureSet: EvalFixtureSet
  readonly scenario: EvalScenario
  readonly agent: AgentProvider
  readonly clock: Clock
  /** Fixtures run at the same time. Defaults to one at a time, which keeps a mock run simple to follow. */
  readonly concurrency?: number
  /** Replaces the system's router. Tests pass a broken one to prove the gates notice. */
  readonly decideRoute?: RouteDecider
}

/** Maps in input order with at most `limit` calls in flight. The workers share one iterator, so each item is taken once. */
async function mapInParallel<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  const queue = items.entries()

  const worker = async (): Promise<void> => {
    for (const [index, item] of queue) results[index] = await work(item)
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))

  return results
}

function addUsage(results: readonly FixtureResult[]): RunUsage {
  let usage: RunUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadInputTokens: 0,
    cacheWriteInputTokens: 0,
    costMicroUsd: 0n,
    latencyMsTotal: 0,
    agentCases: 0,
    fallbackCases: 0,
  }

  for (const { run } of results) {
    if (run.usage === null) continue

    usage = {
      inputTokens: usage.inputTokens + run.usage.inputTokens,
      outputTokens: usage.outputTokens + run.usage.outputTokens,
      cacheReadInputTokens: usage.cacheReadInputTokens + run.usage.cacheReadInputTokens,
      cacheWriteInputTokens: usage.cacheWriteInputTokens + run.usage.cacheWriteInputTokens,
      costMicroUsd: addCost(usage.costMicroUsd, run.usage.costMicroUsd),
      latencyMsTotal: usage.latencyMsTotal + run.usage.latencyMs,
      agentCases: usage.agentCases + 1,
      fallbackCases: usage.fallbackCases + (run.usage.fellBack ? 1 : 0),
    }
  }

  return usage
}

async function runConfig(setup: EvalRunnerSetup, config: EvalConfig): Promise<ConfigRun> {
  const startedAt = setup.clock.now()

  const pipeline =
    config === EvalConfig.RulesOnly
      ? new FixturePipeline(undefined, setup.decideRoute)
      : new FixturePipeline((fixture) => setup.agent.session(fixture), setup.decideRoute)

  const results = await mapInParallel(setup.fixtures, setup.concurrency ?? 1, async (fixture) => {
    const run = await pipeline.run(fixture)
    return { fixture, run, grade: gradeFixture(fixture, run.outcome) }
  })

  return {
    config,
    startedAt,
    results,
    score: scoreRun(
      results.map((result) => result.grade),
      setup.fixtures,
    ),
    usage: addUsage(results),
  }
}

/**
 * Runs every fixture twice through the pipeline: with the agent switched off (the rules-only baseline, where
 * agent-route cases are escalated) and with it on.
 * @param setup - the fixtures, the model and the clock
 * @returns both configurations with their scores
 */
export async function runEvals(setup: EvalRunnerSetup): Promise<EvalBatch> {
  const rulesOnly = await runConfig(setup, EvalConfig.RulesOnly)
  const rulesAndAgent = await runConfig(setup, EvalConfig.RulesAndAgent)

  return {
    batchId: randomUUID(),
    fixtureSet: setup.fixtureSet,
    scenario: setup.scenario,
    model: setup.agent.model,
    promptVersion: PROMPT_VERSION,
    rulesOnly,
    rulesAndAgent,
  }
}

/** Which fixture sets one invocation runs (`npm run evals -- --set`). */
export const EvalSetChoice = { Main: 'main', Hard: 'hard', Both: 'both' } as const

export type EvalSetChoice = (typeof EvalSetChoice)[keyof typeof EvalSetChoice]

/** One invocation over one or both fixture sets, with the same model. A set that was not run is undefined. */
export interface EvalSetRuns {
  /** The gated main set. */
  readonly main: EvalBatch | undefined
  /** The hard set: reported apart and never gated. */
  readonly hard: EvalBatch | undefined
}

/**
 * Runs the main set, then the hard set (`loadHardEvalFixtures`), each as its own batch, so the hard set's score never
 * moves the main set's gates or baseline.
 * @param setup - the model, the clock and the scenario
 * @param choice - which sets to run; both unless the caller narrows it
 * @returns the batches run
 */
export async function runEvalSets(
  setup: Omit<EvalRunnerSetup, 'fixtures' | 'fixtureSet'>,
  choice: EvalSetChoice = EvalSetChoice.Both,
): Promise<EvalSetRuns> {
  const main =
    choice === EvalSetChoice.Hard
      ? undefined
      : await runEvals({ ...setup, fixtures: loadEvalFixtures(), fixtureSet: EvalFixtureSet.Main })
  const hard =
    choice === EvalSetChoice.Main
      ? undefined
      : await runEvals({ ...setup, fixtures: loadHardEvalFixtures(), fixtureSet: EvalFixtureSet.Hard })

  return { main, hard }
}
