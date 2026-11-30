import { describe, expect, it } from 'vitest'

import { Currency } from '../currency'
import { formatMoney } from '../formatMoney'
import { toMinorUnits } from '../minorUnits'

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
