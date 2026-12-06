import { describe, expect, it } from 'vitest'

import { normalizeName, sortTokens } from '../normalize-name'

describe('normalizeName', () => {
  describe.each([
    ['lowercase and punctuation', 'Al-Rashidi, Muhammad.', 'al rashidi muhammad'],
    ['accents', 'José Luís Hernández', 'jose luis hernandez'],
    ['legal suffix Ltd', 'Northern Star Trading Ltd.', 'northern star trading'],
    ['legal suffix GmbH', 'Müller & Söhne GmbH', 'muller sohne'],
    ['extra whitespace', '  Blue   Lotus ', 'blue lotus'],
    ['a name that is only a suffix', 'Ltd', 'ltd'],
    ['only suffixes', 'Co Ltd', 'co ltd'],
    ['empty input', '', ''],
    ['punctuation only', '...', ''],
    ['non-decomposable characters', 'Søren Straße', 'søren straße'],
  ])('with %s', (_label, input, expected) => {
    it('normalizes', () => {
      expect(normalizeName(input)).toBe(expected)
    })
  })
})

describe('sortTokens', () => {
  it('orders words alphabetically', () => {
    expect(sortTokens('petrov ivan sergeyevich')).toBe('ivan petrov sergeyevich')
  })
})
