import { describe, expect, it } from 'vitest'

import { buildTokenMap, describeIban, UnknownTokenError } from '..'
import { TokenKind } from '../pseudonymConstants'
import { makeBundle } from './evidenceBundleFixture'

describe('describeIban', () => {
  it('describes a valid IBAN', () => {
    expect(describeIban('DE89 3704 0044 0532 0130 00')).toStrictEqual({
      countryCode: 'DE',
      expectedLength: 22,
      actualLength: 22,
      lengthMatchesCountry: true,
      checksumValid: true,
    })
  })

  it('flags a wrong length and bad check digits, and a value without a country', () => {
    expect(describeIban('DE8937040044053201300')).toMatchObject({ lengthMatchesCountry: false, checksumValid: false })
    expect(describeIban('12345')).toMatchObject({
      countryCode: null,
      expectedLength: null,
      lengthMatchesCountry: false,
    })
  })
})

describe('TokenMap.kindOf', () => {
  it('returns the kind of a token and throws for an unknown one', () => {
    const tokens = buildTokenMap(makeBundle())

    expect(tokens.kindOf('[NAME:debtor]')).toBe(TokenKind.Name)
    expect(() => tokens.kindOf('[NAME:nobody]')).toThrow(UnknownTokenError)
  })
})
