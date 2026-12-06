import { describe, expect, it } from 'vitest'

import { addCost, callCostMicroUsd, MODEL_PRICING } from '../model-cost'

import type { LlmUsage } from '../llm-client.types'

const HAIKU = 'claude-haiku-5-5'

function usage(overrides: Partial<LlmUsage>): LlmUsage {
  return { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheWriteInputTokens: 0, ...overrides }
}

describe('callCostMicroUsd', () => {
  describe('for a priced model', () => {
    it('charges each kind of token at its own price per million', () => {
      // Haiku 5.5 up to 100,000 prompt tokens: input 0.10, output 0.50, cache write 0.125, cache read 0.01 dollars
      // per million tokens, so 100,000 tokens cost a tenth of that.
      expect({
        input: callCostMicroUsd(HAIKU, usage({ inputTokens: 100_000 })),
        output: callCostMicroUsd(HAIKU, usage({ outputTokens: 100_000 })),
        cacheWrite: callCostMicroUsd(HAIKU, usage({ cacheWriteInputTokens: 100_000 })),
        cacheRead: callCostMicroUsd(HAIKU, usage({ cacheReadInputTokens: 100_000 })),
      }).toStrictEqual({ input: 10_000n, output: 50_000n, cacheWrite: 12_500n, cacheRead: 1_000n })
    })

    it('adds the kinds of one call before rounding, and rounds up to a whole millionth of a dollar', () => {
      // 4,000 * 0.1 + 900 * 0.5 + 300 * 0.125 + 20,000 * 0.01 = 400 + 450 + 37.5 + 200 = 1,087.5 millionths.
      const call = usage({
        inputTokens: 4_000,
        outputTokens: 900,
        cacheWriteInputTokens: 300,
        cacheReadInputTokens: 20_000,
      })

      expect(callCostMicroUsd(HAIKU, call)).toBe(1_088n)
    })

    it('charges nothing for a call that used no tokens, and one millionth for a single input token', () => {
      expect([callCostMicroUsd(HAIKU, usage({})), callCostMicroUsd(HAIKU, usage({ inputTokens: 1 }))]).toStrictEqual([
        0n,
        1n,
      ])
    })

    it('prices Opus 5.5 and Sonnet 5.5 cache reads at their own rate, not a tenth of input', () => {
      const read = usage({ cacheReadInputTokens: 1_000_000 })

      expect([callCostMicroUsd('claude-opus-5-5', read), callCostMicroUsd('claude-sonnet-5-5', read)]).toStrictEqual([
        200_000n,
        100_000n,
      ])
    })
  })

  describe('for Haiku 5.5 over 100,000 prompt tokens', () => {
    it('charges the whole call at the long-prompt card, counting cache reads and writes in the prompt', () => {
      const atLimit = usage({ inputTokens: 40_000, cacheReadInputTokens: 60_000, outputTokens: 1_000 })
      const overLimit = usage({
        inputTokens: 40_000,
        cacheReadInputTokens: 60_000,
        cacheWriteInputTokens: 1,
        outputTokens: 1_000,
      })

      // At the limit: 40,000 * 0.1 + 60,000 * 0.01 + 1,000 * 0.5 = 4,000 + 600 + 500.
      // Over it: 40,000 * 0.5 + 60,000 * 0.05 + 1 * 0.625 + 1,000 * 2.5 = 20,000 + 3,000 + 0.625 + 2,500, rounded up.
      expect([callCostMicroUsd(HAIKU, atLimit), callCostMicroUsd(HAIKU, overLimit)]).toStrictEqual([5_100n, 25_501n])
    })
  })

  describe('for a model without a price', () => {
    it('is unknown, never zero, even when the call used no tokens', () => {
      expect([
        callCostMicroUsd('mock-competent', usage({ inputTokens: 1_200 })),
        callCostMicroUsd('claude-unlisted', usage({})),
      ]).toStrictEqual([undefined, undefined])
    })
  })

  it('has a write price above and a read price below the input price for every model', () => {
    for (const { standard } of Object.values(MODEL_PRICING)) {
      expect(standard.cacheWrite > standard.input && standard.cacheRead < standard.input).toBe(true)
    }
  })
})

describe('addCost', () => {
  it('adds known costs and keeps an unknown one unknown', () => {
    expect([addCost(2n, 3n), addCost(undefined, 3n), addCost(2n, undefined)]).toStrictEqual([5n, undefined, undefined])
  })
})
