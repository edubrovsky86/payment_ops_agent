import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { MatchBasis, PartyRole, SANCTIONS_MATCH_THRESHOLD } from '../constants'
import { SAMPLE_SANCTIONS_LIST } from '../sample-list'
import { nameSimilarity, screenPayment } from '../screen'
import type { Party } from '../../types/evidence'

const IBAN = 'DE89370400440532013000'
const clearParty: Party = { name: 'Anna Schmidt', account: IBAN }

function payment(debtor: Partial<Party>, creditor: Partial<Party>): { debtor: Party; creditor: Party } {
  return { debtor: { ...clearParty, ...debtor }, creditor: { name: 'Hans Becker', account: IBAN, ...creditor } }
}

describe('screenPayment', () => {
  describe('when a name matches a listed name or alias', () => {
    it.each([
      ['exact name', 'Viktor Andreyevich Morozov', 'SAMPLE-1001'],
      ['one-letter typo', 'Viktor Andreyevich Morosov', 'SAMPLE-1001'],
      ['alias', 'Victor Morozov', 'SAMPLE-1001'],
      ['upper case and punctuation', 'MOROZOV, VIKTOR ANDREYEVICH', 'SAMPLE-1001'],
      ['word order swapped', 'Morozov Viktor Andreyevich', 'SAMPLE-1001'],
      ['transliteration Mohammed', 'Mohammed Al Rashidi', 'SAMPLE-1003'],
      ['transliteration Muhammed', 'Muhammed Alrashidi', 'SAMPLE-1003'],
      ['transliteration Sergey', 'Sergey I. Volkov', 'SAMPLE-1008'],
      ['accents', 'José Luis Hernández Castillo', 'SAMPLE-1005'],
      ['legal suffix added', 'Blue Lotus Capital Partners Ltd', 'SAMPLE-1006'],
      ['legal suffix changed', 'Northern Star Trading LLC', 'SAMPLE-1002'],
      ['legal suffix dropped', 'Golden Crescent Exchange', 'SAMPLE-1004'],
    ])('matches %s', (_label, name, entryId) => {
      const result = screenPayment(payment({}, { name }))
      expect(result).toMatchObject({
        type: 'screeningMatch',
        party: PartyRole.Creditor,
        basis: MatchBasis.Name,
        entry: { id: entryId },
      })
      expect(result.type === 'screeningMatch' && result.score).toBeGreaterThanOrEqual(SANCTIONS_MATCH_THRESHOLD)
    })
  })

  describe('when the debtor matches', () => {
    it('reports the debtor with the matched entry, listed name and score', () => {
      const result = screenPayment(payment({ name: 'Victor Morozov' }, {}))
      expect(result).toStrictEqual({
        type: 'screeningMatch',
        party: PartyRole.Debtor,
        basis: MatchBasis.Name,
        entry: SAMPLE_SANCTIONS_LIST[0],
        matchedOn: 'Victor Morozov',
        score: 1,
      })
    })
  })

  describe('when a wallet address is on the list', () => {
    it('matches case-insensitively with a perfect score, whatever the name', () => {
      const address = '0x7F3A9C1D5E8B2046A1C9D3E7F5B80246ACDE1357'
      const result = screenPayment(payment({}, { name: 'Harmless Name', account: address, network: 'ethereum' }))
      expect(result).toStrictEqual({
        type: 'screeningMatch',
        party: PartyRole.Creditor,
        basis: MatchBasis.WalletAddress,
        entry: SAMPLE_SANCTIONS_LIST[3],
        matchedOn: '0x7f3a9c1d5e8b2046a1c9d3e7f5b80246acde1357',
        score: 1,
      })
    })
  })

  describe('when both parties match', () => {
    it('returns the one with the higher score', () => {
      const result = screenPayment(payment({ name: 'Viktor Andreyevich Morosov' }, { name: 'Victor Morozov' }))
      expect(result).toMatchObject({ party: PartyRole.Creditor, score: 1 })
    })
  })

  describe('when nobody is listed (false-positive sanity)', () => {
    it.each([
      'Anna Schmidt',
      'Hans Becker',
      'Maria Garcia Lopez',
      'John Smith',
      'Peter Lindqvist',
      'Sergio Rossi',
      'Pacific Logistics GmbH',
      'Golden Gate Bakery',
      'Blue Ocean Holidays',
      'Olga Nowak',
      'Jan de Vries',
    ])('clears %s', (name) => {
      expect(screenPayment(payment({ name }, { name }))).toStrictEqual({ type: 'screeningClear' })
    })
  })

  describe('when a clear name only looks similar to a listed one', () => {
    it('is flagged for review, because a missed match is worse than a false alarm', () => {
      const result = screenPayment(payment({ name: 'Ahmed Khan' }, {}))
      expect(result).toMatchObject({ type: 'screeningMatch', entry: { id: 'SAMPLE-1007' } })
    })
  })

  describe('with a custom list', () => {
    it('screens against that list only', () => {
      expect(screenPayment(payment({ name: 'Viktor Morozov' }, {}), [])).toStrictEqual({ type: 'screeningClear' })
    })
  })
})

describe('nameSimilarity', () => {
  describe('properties', () => {
    it('is symmetric', () => {
      fc.assert(fc.property(fc.string(), fc.string(), (a, b) => nameSimilarity(a, b) === nameSimilarity(b, a)))
    })

    it('is 1 for a name and itself', () => {
      fc.assert(fc.property(fc.string(), (name) => nameSimilarity(name, name) === 1))
    })

    it('ignores case, accents and a legal suffix', () => {
      fc.assert(
        fc.property(fc.stringMatching(/^[a-z]{3,12}( [a-z]{3,12}){0,2}$/), (name) => {
          return nameSimilarity(name, `${name.toUpperCase()} Ltd.`) === 1
        }),
      )
    })
  })
})
