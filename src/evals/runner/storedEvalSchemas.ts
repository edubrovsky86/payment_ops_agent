import { z } from 'zod'

import { CaseRoute } from '../../../contract/cases/caseRoute'
import { EvalGatewayDecision } from '../../../contract/api/evalApi'
import { proposalSchema } from '../../../contract/gateway/proposal'
import { FixtureCategory } from '../fixtures'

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
