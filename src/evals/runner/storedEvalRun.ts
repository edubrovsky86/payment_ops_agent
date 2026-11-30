import { z } from 'zod'

import { CaseRoute } from '../../types/caseRoute'
import { EvalGatewayDecision } from '../../types/evalApi'
import { proposalSchema } from '../../types/proposal'
import { FixtureCategory } from '../fixtures'

import type { EvalConfig, EvalScenario } from '../../types/evalApi'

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
