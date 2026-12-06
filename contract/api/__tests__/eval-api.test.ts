import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { EvalFixtureSet, evalRunSchema, formatMicroUsd, microUsdSchema } from '../eval-api'
import { evalRunFixture, evalScoresFixture } from './eval-run-fixture'

describe('microUsdSchema', () => {
  it('decodes a decimal string to bigint and encodes it back, beyond the safe range of a number', () => {
    const large = '9007199254740993'

    expect([microUsdSchema.parse(large), z.encode(microUsdSchema, BigInt(large))]).toStrictEqual([
      9_007_199_254_740_993n,
      large,
    ])
  })

  it('rejects a negative cost, a decimal fraction, leading zeros and a number', () => {
    expect(['-1', '1.5', '007', 12].map((input) => microUsdSchema.safeParse(input).success)).toStrictEqual([
      false,
      false,
      false,
      false,
    ])
  })
})

describe('formatMicroUsd', () => {
  it('shows every digit of the millionths, with no rounding', () => {
    expect([formatMicroUsd(0n), formatMicroUsd(18_450n), formatMicroUsd(12_345_678n)]).toStrictEqual([
      '$0.000000',
      '$0.018450',
      '$12.345678',
    ])
  })
})

describe('evalRunSchema', () => {
  it('round-trips a hard-set run with a known and an unknown cost', () => {
    const run = evalRunFixture({
      fixtureSet: EvalFixtureSet.Hard,
      rulesAndAgent: evalScoresFixture({ tokensPerCase: 4_000, costMicroUsd: 18_450n }),
    })

    const wire = z.encode(evalRunSchema, run)

    expect({
      wireCost: [wire.rulesOnly.costMicroUsd, wire.rulesAndAgent.costMicroUsd],
      decoded: evalRunSchema.parse(wire),
    }).toStrictEqual({ wireCost: [null, '18450'], decoded: run })
  })
})
