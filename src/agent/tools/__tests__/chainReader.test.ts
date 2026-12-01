import { describe, expect, it } from 'vitest'

import { chainTransferOf, networksInRegistry } from '../chainReader'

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

describe('networksInRegistry', () => {
  const SHARED = '0x2222222222222222222222222222222222222222'
  const BASE_ONLY = '0x1111111111111111111111111111111111111111'
  const registry = { base: [BASE_ONLY, SHARED], ethereum: [SHARED.toUpperCase().replace('0X', '0x')] }

  it.each([
    ['an address on one network', BASE_ONLY, ['base']],
    ['an address on two networks, in network order, without case', SHARED, ['ethereum', 'base']],
    ['no network for an unlisted address', '0x3333333333333333333333333333333333333333', []],
  ])('finds %s', (_name, address, networks) => {
    expect(networksInRegistry(registry, address)).toStrictEqual(networks)
  })
})
