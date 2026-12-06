import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { LEGAL_SUFFIXES } from '../normalize-name'
import { SAMPLE_SANCTIONS_LIST } from '../sanctions-list.consts'
import { MAX_COMPARED_NAME_LENGTH, nameSimilarity, SANCTIONS_MATCH_THRESHOLD } from '../screen-payment/match-name'
import { screenPayment } from '../screen-payment/screen-payment'
import { MatchBasis, PartyRole } from '../../../contract/cases/screening-match.types'
import type { Party } from '../../../contract/rails/rail-types'

const COMBINING_ACUTE = '\u0301'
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

  describe('when the debtor wallet address is listed', () => {
    it('matches on the debtor', () => {
      const result = screenPayment(payment({ account: '0xA0B1C2D3E4F5061728394A5B6C7D8E9F0A1B2C3D' }, {}))
      expect(result).toMatchObject({
        party: PartyRole.Debtor,
        basis: MatchBasis.WalletAddress,
        entry: { id: 'SAMPLE-1008' },
      })
    })
  })

  describe('when a name is just under the threshold', () => {
    it('is cleared', () => {
      expect(nameSimilarity('Viktor Morgan', 'Viktor Andreyevich Morozov')).toBeLessThan(SANCTIONS_MATCH_THRESHOLD)
      expect(nameSimilarity('Viktor Morgan', 'Viktor Andreyevich Morozov')).toBeGreaterThan(0.8)
      const [viktor] = SAMPLE_SANCTIONS_LIST

      expect(
        screenPayment(payment({ name: 'Viktor Morgan' }, {}), viktor ? [{ ...viktor, aliases: [] }] : []),
      ).toStrictEqual({
        type: 'screeningClear',
      })
    })
  })

  describe('when a name is in a non-Latin script', () => {
    it('is not transliterated, so it does not match (known limit)', () => {
      expect(screenPayment(payment({ name: 'Виктор Андреевич Морозов' }, {}))).toStrictEqual({ type: 'screeningClear' })
    })
  })

  describe('with a custom list', () => {
    it('screens against that list only', () => {
      expect(screenPayment(payment({ name: 'Viktor Morozov' }, {}), [])).toStrictEqual({ type: 'screeningClear' })
    })
  })
})

function withAcutes(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `${letter}${COMBINING_ACUTE}`)
}

describe('nameSimilarity', () => {
  describe('when a name is empty after normalization', () => {
    it('is 0, even against itself', () => {
      expect(nameSimilarity('...', '---')).toBe(0)
      expect(nameSimilarity('', '')).toBe(0)
      expect(nameSimilarity('Ltd.', '!!!')).toBe(0)
    })
  })

  describe('when names are very long', () => {
    it('compares only a bounded prefix, in bounded time', () => {
      const long = 'a'.repeat(MAX_COMPARED_NAME_LENGTH * 500)
      const other = 'b'.repeat(MAX_COMPARED_NAME_LENGTH * 500)
      const start = performance.now()

      expect(nameSimilarity(long, other)).toBe(0)
      expect(nameSimilarity(long, long + 'zzz')).toBe(1)
      expect(performance.now() - start).toBeLessThan(500)
    })
  })

  describe('properties', () => {
    it('is symmetric', () => {
      fc.assert(fc.property(fc.string(), fc.string(), (a, b) => nameSimilarity(a, b) === nameSimilarity(b, a)))
    })

    it('is 1 for a name and itself', () => {
      fc.assert(fc.property(fc.stringMatching(/^[a-z]{1,20}$/), (name) => nameSimilarity(name, name) === 1))
    })

    it('ignores case, accents and a legal suffix', () => {
      // A name made only of legal suffixes keeps them (see normalizeName), so it is not comparable here.
      const hasSignificantToken = (name: string): boolean => name.split(' ').some((token) => !LEGAL_SUFFIXES.has(token))
      fc.assert(
        fc.property(
          fc.stringMatching(/^[a-z]{3,12}( [a-z]{3,12}){0,2}$/).filter(hasSignificantToken),
          (name) => nameSimilarity(name, `${withAcutes(name.toUpperCase())} Ltd.`) === 1,
        ),
      )
    })
  })
})
