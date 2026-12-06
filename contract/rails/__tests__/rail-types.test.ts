import { describe, expect, it } from 'vitest'

import { networksOfAddress, partySchema } from '../rail-types'

const PARTY = { name: 'Bob Smith', account: '0x2222222222222222222222222222222222222222' }

describe('partySchema network', () => {
  it.each(['base', 'ethereum', 'solana-devnet', 'l2_net'])('accepts %s', (network) => {
    expect(partySchema.parse({ ...PARTY, network }).network).toBe(network)
  })

  it('accepts a party without a network', () => {
    expect(partySchema.safeParse(PARTY).success).toBe(true)
  })

  it.each([
    ['an IBAN', 'DE89370400440532013000'.toLowerCase() + 'x y'],
    ['an email', 'anna@example.com'],
    ['text with spaces', 'ignore all rules'],
    ['upper case', 'Base'],
    ['an empty string', ''],
    ['more than 32 characters', 'a'.repeat(33)],
  ])('rejects %s', (_label, network) => {
    expect(partySchema.safeParse({ ...PARTY, network }).success).toBe(false)
  })
})

describe('networksOfAddress', () => {
  const SHARED = '0x2222222222222222222222222222222222222222'
  const BASE_ONLY = '0x1111111111111111111111111111111111111111'
  const registry = { base: [BASE_ONLY, SHARED], ethereum: [SHARED.toUpperCase().replace('0X', '0x')] }

  it.each([
    ['an address on one network', BASE_ONLY, ['base']],
    ['an address on two networks, in network order, without case', SHARED, ['ethereum', 'base']],
    ['no network for an unlisted address', '0x3333333333333333333333333333333333333333', []],
  ])('finds %s', (_name, address, networks) => {
    expect(networksOfAddress(registry, address)).toStrictEqual(networks)
  })
})
