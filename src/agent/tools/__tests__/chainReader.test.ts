import { describe, expect, it } from 'vitest'

import { chainTransferOf } from '../chainReader'

const BASE = { network: 'base', settled: false, rejectedWith: undefined, broadcast: true }

describe('chainTransferOf', () => {
  describe('from a recorded transfer', () => {
    it.each([
      ['an unknown or non-stablecoin payment', undefined],
      ['a payment with no rail event', { ...BASE, broadcast: false }],
    ])('finds nothing for %s', (_name, transfer) => {
      expect(chainTransferOf(transfer)).toBeUndefined()
    })

    it.each([
      ['a settled payment as final', { ...BASE, settled: true }, { network: 'base', confirmations: 3, final: true }],
      ['an accepted payment as in progress', BASE, { network: 'base', confirmations: 0, final: false }],
      [
        'a wrong-network rejection after one confirmation',
        { ...BASE, rejectedWith: 'SC_WRONG_NETWORK' },
        { network: 'base', confirmations: 1, final: false },
      ],
      [
        'an unconfirmed transaction dropped before finality',
        { ...BASE, rejectedWith: 'SC_UNCONFIRMED' },
        { network: 'base', confirmations: 2, final: false },
      ],
    ])('reports %s', (_name, transfer, expected) => {
      expect(chainTransferOf(transfer)).toStrictEqual(expected)
    })
  })
})
