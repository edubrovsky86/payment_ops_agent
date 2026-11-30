import { describe, expect, it } from 'vitest'

import { ValidationError } from '../../errors/requestErrors'
import { Currency } from '../currency'
import { formatMoney } from '../formatMoney'
import { parseMoney } from '../parseMoney'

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
