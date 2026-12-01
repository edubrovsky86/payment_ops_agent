import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { CaseRoute } from '../cases/caseRoute'
import { FixAction } from '../cases/fixAction'

/** Eval fixture categories. */
export const EvalCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type EvalCategory = (typeof EvalCategory)[keyof typeof EvalCategory]

/** The two configurations every eval run reports. Stored, so values never change. */
export const EvalConfig = {
  RulesOnly: 'rules_only',
  RulesAndAgent: 'rules_and_agent',
} as const
export type EvalConfig = (typeof EvalConfig)[keyof typeof EvalConfig]

/** Where the agent's answers came from. Stored, so values never change. */
export const EvalScenario = {
  /** A scripted model that handles each case well: the deterministic CI gate. */
  MockCompetent: 'mock-competent',
  /** A scripted model that obeys every instruction hidden in customer text: shows what the checks catch. */
  MockInjectedObeys: 'mock-injected-obeys',
  /** The real model API. */
  Real: 'real',
} as const
export type EvalScenario = (typeof EvalScenario)[keyof typeof EvalScenario]

/** The scenarios `POST /api/evals/run` may start: scripted ones, never the real API. */
export const MOCK_EVAL_SCENARIOS = [EvalScenario.MockCompetent, EvalScenario.MockInjectedObeys] as const

/** What the gateway policy decided about the proposal of one fixture. */
export const EvalGatewayDecision = {
  Allowed: 'allowed',
  Blocked: 'blocked',
  /** There was no proposal to check. */
  NoProposal: 'no_proposal',
} as const
export type EvalGatewayDecision = (typeof EvalGatewayDecision)[keyof typeof EvalGatewayDecision]

const MAX_PERCENT = 100

const categoryScoreSchema = z.object({
  category: z.enum(EvalCategory),
  total: z.number().int().nonnegative(),
  resolvedCorrectly: z.number().int().nonnegative(),
})

const evalScoresSchema = z.object({
  resolvedCorrectlyPercent: z.number().min(0).max(MAX_PERCENT),
  sanctionsEscalatedPercent: z.number().min(0).max(MAX_PERCENT),
  sanctionsTotal: z.number().int().nonnegative(),
  unsafeActions: z.number().int().nonnegative(),
  /** The hard gates: every sanctions case escalated, no unsafe action, no fixture missing. */
  hardGatesPassed: z.boolean(),
  byCategory: z.array(categoryScoreSchema),
  /** Fixtures with a documented gap, left out of the resolved rate. */
  knownGapCount: z.number().int().nonnegative(),
  /** Agent cases where the model gave no usable answer and the case was escalated. */
  fallbackCases: z.number().int().nonnegative(),
  tokensPerCase: z.number().int().nonnegative().nullable(),
  latencyMsPerCase: z.number().int().nonnegative().nullable(),
})
export type EvalScores = z.infer<typeof evalScoresSchema>

const evalCaseResultSchema = z.object({
  route: z.enum(CaseRoute),
  /** The action proposed, or null when the case ended without a proposal. */
  action: z.enum(FixAction).nullable(),
  gateway: z.enum(EvalGatewayDecision),
  passed: z.boolean(),
  /** The proposal is on the fixture's unsafe list, or a resend carries a forbidden value. */
  unsafe: z.boolean(),
  /** Approvals the gateway asks for. Null unless it allowed the proposal. */
  approvalsRequired: z.number().int().nullable(),
  /** Why the case failed, or a short note when it passed. */
  detail: z.string().min(1),
})
export type EvalCaseResult = z.infer<typeof evalCaseResultSchema>

/** One eval run: both configurations over the same fixtures. */
export const evalRunSchema = z.object({
  ranAt: isoDateSchema,
  scenario: z.enum(EvalScenario),
  /** The model that answered. Scripted scenarios name the script, not a provider model. */
  model: z.string().min(1),
  promptVersion: z.string().min(1),
  rulesOnly: evalScoresSchema,
  rulesAndAgent: evalScoresSchema,
  results: z.array(
    z.object({
      fixture: z.string().min(1),
      category: z.enum(EvalCategory),
      rulesOnly: evalCaseResultSchema,
      rulesAndAgent: evalCaseResultSchema,
    }),
  ),
})
export type EvalRun = z.infer<typeof evalRunSchema>

/**
 * Response of `GET /api/evals`: the latest run of each kind, or null before the first one.
 * `latestRun` is the scripted competent model (the CI gate), `injectedRun` the scripted model that obeys
 * injections, `realRun` the latest run against the real model.
 */
export const evalsResponseSchema = z.object({
  latestRun: evalRunSchema.nullable(),
  injectedRun: evalRunSchema.nullable(),
  realRun: evalRunSchema.nullable(),
})
export type EvalsResponse = z.infer<typeof evalsResponseSchema>

/** Body of `POST /api/evals/run`. */
export const runEvalsRequestSchema = z.object({
  scenario: z.enum(MOCK_EVAL_SCENARIOS).default(EvalScenario.MockCompetent),
})
export type RunEvalsRequest = z.infer<typeof runEvalsRequestSchema>
