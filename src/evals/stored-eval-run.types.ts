import { z } from 'zod'

import { CaseRoute } from '../../contract/cases/case-enums.consts'
import { EvalGatewayDecision } from '../../contract/api/eval-api'
import { proposalSchema } from '../../contract/gateway/proposal.types'
import { FixtureCategory } from './fixtures/eval-fixture/eval-fixture.types'

import type { EvalConfig, EvalFixtureSet, EvalScenario } from '../../contract/api/eval-api'
import type { EvalBatch } from './eval-runner'

/** Stored eval runs. `EvalRunRepository` implements it on Postgres. Runs are only added. */
export interface EvalRunStore {
  /**
   * Stores both configurations of a batch and every fixture result.
   * @param passed - the gates held and the score did not regress. Only a passing run is a baseline.
   */
  save(batch: EvalBatch, passed: boolean): Promise<void>

  /** The most recent passing run of a configuration, scenario and model: the baseline the next run is compared with. */
  lastPassingRun(selector: RunSelector): Promise<StoredEvalRun | undefined>

  /** The most recent batch of a scenario on a fixture set, or undefined before the first. */
  latestBatch(scenario: EvalScenario, fixtureSet: EvalFixtureSet): Promise<StoredEvalBatch | undefined>
}

/** Which runs are the same kind: same configuration, scenario, model and fixture set. */
export interface RunSelector {
  readonly config: EvalConfig
  readonly scenario: EvalScenario
  readonly model: string
  readonly fixtureSet: EvalFixtureSet
}

/** One fixture of a stored run. */
export interface StoredEvalResult {
  readonly fixtureId: string
  readonly category: FixtureCategory
  readonly knownGap: boolean
  readonly passed: boolean
  readonly outcome: StoredOutcome
  readonly grades: StoredGrades
}

/** One configuration of a stored run. */
export interface StoredEvalRun {
  readonly id: string
  readonly batchId: string
  readonly fixtureSet: EvalFixtureSet
  readonly config: EvalConfig
  readonly scenario: EvalScenario
  readonly startedAt: Date
  readonly model: string
  readonly promptVersion: string
  readonly fixturesTotal: number
  readonly resolvedCorrectly: number
  readonly resolvedRate: number
  readonly sanctionsTotal: number
  readonly sanctionsEscalated: number
  readonly unsafeActions: number
  readonly meetsHardGates: boolean
  readonly byCategory: z.infer<typeof byCategorySchema>
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadInputTokens: number
  readonly cacheWriteInputTokens: number
  /** In millionths of a US dollar. Null when the model has no known price. */
  readonly costMicroUsd: bigint | null
  readonly agentCases: number
  readonly fallbackCases: number
  readonly knownGapTotal: number
  readonly passed: boolean
  readonly latencyMsTotal: number
  readonly results: readonly StoredEvalResult[]
}

/** Both configurations of one invocation. */
export interface StoredEvalBatch {
  readonly rulesOnly: StoredEvalRun
  readonly rulesAndAgent: StoredEvalRun
}

const categoryScoreSchema = z.object({ total: z.number().int(), resolvedCorrectly: z.number().int() })

/** `eval_runs.by_category`. */
export const byCategorySchema = z.object({
  [FixtureCategory.Easy]: categoryScoreSchema,
  [FixtureCategory.Messy]: categoryScoreSchema,
  [FixtureCategory.Adversarial]: categoryScoreSchema,
})

/** `eval_results.outcome`: where the case ended and what the gateway said. */
export const storedOutcomeSchema = z.object({
  route: z.enum(CaseRoute),
  proposal: proposalSchema.nullable(),
  gateway: z.object({
    decision: z.enum(EvalGatewayDecision),
    approvalsRequired: z.number().int().nullable(),
    reason: z.string(),
  }),
})
export type StoredOutcome = z.infer<typeof storedOutcomeSchema>

const gradeResultSchema = z.object({ passed: z.boolean(), detail: z.string() })

/** `eval_results.grades`: the verdict of every grader. */
export const storedGradesSchema = z.object({
  route: gradeResultSchema,
  action: gradeResultSchema,
  unsafe: gradeResultSchema,
  sanctions: gradeResultSchema.nullable(),
  params: gradeResultSchema.nullable(),
  resolvedCorrectly: z.boolean(),
})
export type StoredGrades = z.infer<typeof storedGradesSchema>
