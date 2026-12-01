import { describe, expect, it } from 'vitest'

import { partySchema } from '../../../contract/rails/railTypes'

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
