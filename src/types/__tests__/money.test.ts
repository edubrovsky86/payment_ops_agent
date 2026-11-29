import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { ValidationError } from '../../errors'
import {
  Currency,
  formatMoney,
  minorUnitsSchema,
  moneySchema,
  parseMoney,
  positiveMinorUnitsSchema,
  toMinorUnits,
} from '../money'

describe('formatMoney', () => {
  describe('when the currency has 2 decimals', () => {
    it('groups thousands and shows cents', () => {
      expect(formatMoney({ amount: toMinorUnits(120_050n), currency: Currency.Eur })).toBe('1,200.50 EUR')
      expect(formatMoney({ amount: toMinorUnits(5n), currency: Currency.Eur })).toBe('0.05 EUR')
      expect(formatMoney({ amount: toMinorUnits(0n), currency: Currency.Eur })).toBe('0.00 EUR')
    })

    it('shows the sign of a negative amount and can leave the code out', () => {
      const money = { amount: toMinorUnits(-123_456_789n), currency: Currency.Eur }

      expect(formatMoney(money, { includeCode: false })).toBe('-1,234,567.89')
    })
  })

  describe('when the currency has 6 decimals', () => {
    it('shows every digit of the scale', () => {
      expect(formatMoney({ amount: toMinorUnits(3_200_000_001n), currency: Currency.Usdc })).toBe('3,200.000001 USDC')
      expect(formatMoney({ amount: toMinorUnits(10_000n), currency: Currency.Usdc })).toBe('0.010000 USDC')
    })
  })
})

describe('parseMoney', () => {
  describe('when the text fits the scale', () => {
    it('returns minor units for each currency', () => {
      expect(parseMoney('1200.5', Currency.Eur)).toStrictEqual({ amount: 120_050n, currency: Currency.Eur })
      expect(parseMoney('-0.01', Currency.Usdc)).toStrictEqual({ amount: -10_000n, currency: Currency.Usdc })
      expect(parseMoney('7', Currency.Eur)).toStrictEqual({ amount: 700n, currency: Currency.Eur })
    })

    it('round-trips through formatMoney', () => {
      const money = parseMoney('9876543.21', Currency.Eur)

      expect(parseMoney(formatMoney(money, { includeCode: false }).replaceAll(',', ''), Currency.Eur)).toStrictEqual(
        money,
      )
    })
  })

  describe('when the text is invalid', () => {
    it('rejects digits finer than the scale instead of rounding', () => {
      expect(() => parseMoney('1.005', Currency.Eur)).toThrow(ValidationError)
    })

    it('rejects text that is not a decimal number', () => {
      expect(() => parseMoney('1,5', Currency.Eur)).toThrow(ValidationError)
      expect(() => parseMoney('abc', Currency.Eur)).toThrow(ValidationError)
    })
  })
})

describe('minorUnitsSchema', () => {
  it('decodes a decimal string to bigint and encodes it back', () => {
    const decoded = minorUnitsSchema.parse('9007199254740993')

    expect(decoded).toBe(9_007_199_254_740_993n)
    expect(z.encode(minorUnitsSchema, decoded)).toBe('9007199254740993')
  })

  it('rejects numbers, decimals and text', () => {
    expect(minorUnitsSchema.safeParse(12).success).toBe(false)
    expect(minorUnitsSchema.safeParse('1.5').success).toBe(false)
    expect(minorUnitsSchema.safeParse('abc').success).toBe(false)
  })
})

describe('positiveMinorUnitsSchema', () => {
  it('accepts amounts above zero only', () => {
    expect(positiveMinorUnitsSchema.safeParse('1').success).toBe(true)
    expect(positiveMinorUnitsSchema.safeParse('0').success).toBe(false)
    expect(positiveMinorUnitsSchema.safeParse('-5').success).toBe(false)
  })
})

describe('moneySchema', () => {
  it('parses and encodes an amount paired with its currency', () => {
    const money = moneySchema.parse({ amount: '120050', currency: 'EUR' })

    expect(money).toStrictEqual({ amount: 120_050n, currency: Currency.Eur })
    expect(z.encode(moneySchema, money)).toStrictEqual({ amount: '120050', currency: 'EUR' })
  })
})

describe('minorUnitsSchema canonical form', () => {
  it('rejects -0, leading zeros and a plus sign', () => {
    for (const text of ['-0', '007', '-007', '+5', '00', '']) {
      expect(minorUnitsSchema.safeParse(text).success, text).toBe(false)
    }
    expect(minorUnitsSchema.safeParse('0').success).toBe(true)
  })

  it('accepts exactly the signed 64-bit range and round-trips its edges', () => {
    const max = '9223372036854775807'
    const min = '-9223372036854775808'

    expect(z.encode(minorUnitsSchema, minorUnitsSchema.parse(max))).toBe(max)
    expect(z.encode(minorUnitsSchema, minorUnitsSchema.parse(min))).toBe(min)
    expect(minorUnitsSchema.safeParse('9223372036854775808').success).toBe(false)
    expect(minorUnitsSchema.safeParse('-9223372036854775809').success).toBe(false)
  })
})
