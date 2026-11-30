import type { z } from 'zod'

import type { EvalConfig, EvalScenario } from '../../../contract/api/evalApi'
import type { FixtureCategory } from '../fixtures'
import type { byCategorySchema, StoredGrades, StoredOutcome } from './storedEvalSchemas'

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
