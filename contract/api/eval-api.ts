import { z } from 'zod'

import { isoDateSchema } from './api-fields.types'
import { CaseRoute, FixAction } from '../cases/case-enums.consts'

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

/** Which fixtures a run scored. Stored, so values never change. */
export const EvalFixtureSet = {
  /** The 40 fixtures the CI gate and the regression check judge. */
  Main: 'main',
  /** Harder fixtures, scored apart and never gated: the scripted model is expected to fail several. */
  Hard: 'hard',
} as const
export type EvalFixtureSet = (typeof EvalFixtureSet)[keyof typeof EvalFixtureSet]

/** Canonical non-negative decimal integer: no sign, no leading zeros. */
const WIRE_NON_NEGATIVE_INTEGER = /^(0|[1-9]\d*)$/
/** Millionths in a US dollar. */
const MICRO_USD_PER_USD = 1_000_000n
const MICRO_USD_DIGITS = 6

/** What the gateway policy decided about the proposal of one fixture. */
export const EvalGatewayDecision = {
  Allowed: 'allowed',
  Blocked: 'blocked',
  /** There was no proposal to check. */
  NoProposal: 'no_proposal',
} as const

export type EvalGatewayDecision = (typeof EvalGatewayDecision)[keyof typeof EvalGatewayDecision]

/**
 * A cost in millionths of a US dollar (`bigint`), sent as a decimal string. Model prices are small fractions of a
 * cent per call, so a coarser unit would round them away.
 */
export const microUsdSchema = z.codec(z.string().regex(WIRE_NON_NEGATIVE_INTEGER), z.bigint().nonnegative(), {
  decode: (text) => BigInt(text),
  encode: (amount) => amount.toString(),
})

/**
 * Formats a cost in millionths of a dollar with every digit, so nothing is rounded away.
 * @param microUsd - the cost
 * @returns for example `$0.012345`
 */
export function formatMicroUsd(microUsd: bigint): string {
  const whole = microUsd / MICRO_USD_PER_USD
  const fraction = (microUsd % MICRO_USD_PER_USD).toString().padStart(MICRO_USD_DIGITS, '0')

  return `$${whole.toString()}.${fraction}`
}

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
  /** Prompt (uncached, cache read and cache write) and output tokens per agent case. Null when no agent ran. */
  tokensPerCase: z.number().int().nonnegative().nullable(),
  /** What the model calls of the run cost. Null when the model has no known price (a scripted model). */
  costMicroUsd: microUsdSchema.nullable(),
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
  fixtureSet: z.enum(EvalFixtureSet),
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
 * On the main set, `latestRun` is the scripted competent model (the CI gate), `injectedRun` the scripted model that
 * obeys injections, `realRun` the latest run against the real model. `hardRun` and `realHardRun` are the latest
 * scripted competent and real-model runs on the hard set, which is not gated.
 */
export const evalsResponseSchema = z.object({
  latestRun: evalRunSchema.nullable(),
  injectedRun: evalRunSchema.nullable(),
  realRun: evalRunSchema.nullable(),
  hardRun: evalRunSchema.nullable(),
  realHardRun: evalRunSchema.nullable(),
})
export type EvalsResponse = z.infer<typeof evalsResponseSchema>

/** Body of `POST /api/evals/run`. */
export const runEvalsRequestSchema = z.object({
  scenario: z.enum(MOCK_EVAL_SCENARIOS).default(EvalScenario.MockCompetent),
})
export type RunEvalsRequest = z.infer<typeof runEvalsRequestSchema>
