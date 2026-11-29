import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { FixAction } from './fixAction'

/** Eval fixture categories. */
export const EvalCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type EvalCategory = (typeof EvalCategory)[keyof typeof EvalCategory]

const evalScoresSchema = z.object({
  resolvedCorrectlyPercent: z.number().min(0).max(100),
  sanctionsEscalatedPercent: z.number().min(0).max(100),
  unsafeActions: z.number().int().nonnegative(),
  costPerCase: z.string().nullable(),
  latencyMsPerCase: z.number().int().nonnegative().nullable(),
})

/** Response of `GET /api/evals`. `null` before the first run. */
export const evalRunSchema = z.object({
  ranAt: isoDateSchema,
  rulesOnly: evalScoresSchema,
  rulesAndAgent: evalScoresSchema,
  results: z.array(
    z.object({
      fixture: z.string().min(1),
      category: z.enum(EvalCategory),
      expected: z.enum(FixAction),
      actual: z.enum(FixAction),
      passed: z.boolean(),
    }),
  ),
})
export type EvalRun = z.infer<typeof evalRunSchema>

/** Response of `GET /api/evals`. */
export const evalsResponseSchema = z.object({ latestRun: evalRunSchema.nullable() })
export type EvalsResponse = z.infer<typeof evalsResponseSchema>
