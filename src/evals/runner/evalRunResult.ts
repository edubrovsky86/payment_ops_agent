import type { EvalConfig, EvalScenario } from '../../../contract/api/evalApi'
import type { EvalFixture } from '../fixtures'
import type { EvalScore, FixtureGrade } from '../graders'
import type { FixtureRun } from './fixturePipeline'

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
  readonly scenario: EvalScenario
  /** The model of the agent configuration. The rules-only configuration has none. */
  readonly model: string
  readonly promptVersion: string
  readonly rulesOnly: ConfigRun
  readonly rulesAndAgent: ConfigRun
}
