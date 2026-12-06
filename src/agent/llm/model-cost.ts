import type { LlmUsage } from './llm-client.types'

/** What one model charges, in millionths of a US dollar per million tokens of each kind. */
export interface ModelPrice {
  readonly input: bigint
  readonly output: bigint
  /** Writing the prompt prefix to the 5-minute cache: 1.25 times the input price. */
  readonly cacheWrite: bigint
  /** Reading the prompt prefix from the cache. */
  readonly cacheRead: bigint
}

/** A model's prices: one rate card, or a higher one for prompts over a length. */
export interface ModelPricing {
  readonly standard: ModelPrice
  /** Applies to a whole call whose prompt (uncached, cache read and cache write tokens) is over `aboveTokens`. */
  readonly longPrompt?: { readonly aboveTokens: number; readonly price: ModelPrice }
}

/** Claude Haiku 5.5 prices a call by prompt length: over this many prompt tokens the whole call pays the higher card. */
const HAIKU_5_5_LONG_PROMPT_TOKENS = 100_000

/**
 * Prices per model id, from https://platform.claude.com/docs/en/about-claude/pricing (Claude API, global routing, as
 * of 2026-12-01). A model not listed has no known price, and its cost is shown as unknown, never as zero. Update
 * this table when a price changes; stored eval runs keep the cost they were saved with.
 */
export const MODEL_PRICING: Readonly<Record<string, ModelPricing>> = {
  'claude-haiku-5-5': {
    standard: { input: 100_000n, output: 500_000n, cacheWrite: 125_000n, cacheRead: 10_000n },
    longPrompt: {
      aboveTokens: HAIKU_5_5_LONG_PROMPT_TOKENS,
      price: { input: 500_000n, output: 2_500_000n, cacheWrite: 625_000n, cacheRead: 50_000n },
    },
  },
  'claude-sonnet-5-5': {
    standard: { input: 2_000_000n, output: 10_000_000n, cacheWrite: 2_500_000n, cacheRead: 100_000n },
  },
  'claude-opus-5-5': {
    standard: { input: 4_000_000n, output: 20_000_000n, cacheWrite: 5_000_000n, cacheRead: 200_000n },
  },
}

/** Prices are per million tokens. */
const TOKENS_PER_PRICE_UNIT = 1_000_000n

function priceFor(pricing: ModelPricing, prompt: number): ModelPrice {
  return pricing.longPrompt !== undefined && prompt > pricing.longPrompt.aboveTokens
    ? pricing.longPrompt.price
    : pricing.standard
}

/** Every token the call sent: uncached, read from the cache and written to it. */
function promptTokens(usage: LlmUsage): number {
  return usage.inputTokens + usage.cacheReadInputTokens + usage.cacheWriteInputTokens
}

function ceilDiv(dividend: bigint, divisor: bigint): bigint {
  return (dividend + divisor - 1n) / divisor
}

/**
 * What one model call cost, in millionths of a US dollar, rounded up (by at most one millionth of a dollar per call).
 * A call that timed out or failed is logged with 0 tokens, because no usage came back, though the provider may still
 * bill it: a run with timeouts or provider errors under-reports its cost.
 * @param model - the model id the provider answered with
 * @param usage - the call's token counts
 * @returns the cost, or undefined when the model has no known price
 */
export function callCostMicroUsd(model: string, usage: LlmUsage): bigint | undefined {
  const modelPricing = MODEL_PRICING[model]

  if (modelPricing === undefined) return undefined

  const price = priceFor(modelPricing, promptTokens(usage))
  const scaled =
    BigInt(usage.inputTokens) * price.input +
    BigInt(usage.outputTokens) * price.output +
    BigInt(usage.cacheWriteInputTokens) * price.cacheWrite +
    BigInt(usage.cacheReadInputTokens) * price.cacheRead

  return ceilDiv(scaled, TOKENS_PER_PRICE_UNIT)
}

/**
 * Adds two costs. Unknown stays unknown: a total with an unpriced call in it is not a known cost.
 * @returns the sum, or undefined when either is unknown
 */
export function addCost(left: bigint | undefined, right: bigint | undefined): bigint | undefined {
  return left === undefined || right === undefined ? undefined : left + right
}
