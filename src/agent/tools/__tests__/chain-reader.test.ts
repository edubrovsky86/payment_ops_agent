import { describe, expect, it } from 'vitest'

import { chainTransferOf } from '../chain-reader'

const BASE = { network: 'base', settled: false, broadcast: true }

describe('chainTransferOf', () => {
  describe('from a recorded transfer', () => {
    it.each([
      ['an unknown or non-stablecoin payment', undefined],
      ['a payment with no rail event', { ...BASE, broadcast: false }],
    ])('finds nothing for %s', (_name, transfer) => {
      expect(chainTransferOf(transfer)).toBeUndefined()
    })

    it('reports a settled payment as final, with the confirmations finality takes', () => {
      expect(chainTransferOf({ ...BASE, settled: true })).toStrictEqual({
        network: 'base',
        confirmations: 3,
        final: true,
      })
    })

    it('reports any other broadcast payment as not final, without the confirmations the tables do not record', () => {
      expect(chainTransferOf(BASE)).toStrictEqual({ network: 'base', final: false })
    })
  })
})
