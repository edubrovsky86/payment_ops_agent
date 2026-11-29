import { describe, expect, it } from 'vitest'

import { normalizeName } from '../normalize'

describe('normalizeName', () => {
  describe.each([
    ['lowercase and punctuation', 'Al-Rashidi, Muhammad.', 'al rashidi muhammad'],
    ['accents', 'José Luís Hernández', 'jose luis hernandez'],
    ['legal suffix Ltd', 'Northern Star Trading Ltd.', 'northern star trading'],
    ['legal suffix GmbH', 'Müller & Söhne GmbH', 'muller sohne'],
    ['extra whitespace', '  Blue   Lotus ', 'blue lotus'],
    ['a name that is only a suffix', 'Ltd', 'ltd'],
  ])('with %s', (_label, input, expected) => {
    it('normalizes', () => {
      expect(normalizeName(input)).toBe(expected)
    })
  })
})
