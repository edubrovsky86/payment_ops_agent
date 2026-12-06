import { describe, expect, it } from 'vitest'

import { toMinorUnits } from '../../../../contract/money/minor-units'
import { fromRawAmount, toRawAmount } from '../stablecoin-chain'

describe('raw amounts', () => {
  describe('fromRawAmount', () => {
    it('keeps a 6-decimal token amount as is', () => {
      expect(fromRawAmount(1_234_567n, 6)).toBe(1_234_567n)
    })

    it('scales an 18-decimal token amount down to the ledger scale', () => {
      expect(fromRawAmount(1_234_567_000_000_000_000n, 18)).toBe(1_234_567n)
    })

    it('rejects digits finer than the ledger scale instead of rounding', () => {
      expect(() => fromRawAmount(1_500_000_000_000_001n, 18)).toThrow('finer than 6 decimals')
    })
  })

  describe('toRawAmount', () => {
    it('scales ledger units up to an 18-decimal token', () => {
      expect(toRawAmount(toMinorUnits(2n), 18)).toBe(2_000_000_000_000n)
    })

    it('rejects a token with fewer decimals when digits would be lost', () => {
      expect(() => toRawAmount(toMinorUnits(1_500_001n), 2)).toThrow('finer than 2 decimals')
    })
  })
})
