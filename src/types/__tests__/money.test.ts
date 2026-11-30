import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { Currency } from '../currency'
import { moneySchema } from '../money'

describe('moneySchema', () => {
  it('parses and encodes an amount paired with its currency', () => {
    const money = moneySchema.parse({ amount: '120050', currency: 'EUR' })

    expect(money).toStrictEqual({ amount: 120_050n, currency: Currency.Eur })
    expect(z.encode(moneySchema, money)).toStrictEqual({ amount: '120050', currency: 'EUR' })
  })
})
