import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { jaroWinkler } from '../jaro-winkler'

describe('jaroWinkler', () => {
  describe('known values', () => {
    it.each([
      ['martha', 'marhta', 0.961],
      ['dixon', 'dicksonx', 0.813],
      ['dwayne', 'duane', 0.84],
      ['abc', 'xyz', 0],
      ['', 'abc', 0],
      ['', '', 1],
    ])('scores %s vs %s', (a, b, expected) => {
      expect(jaroWinkler(a, b)).toBeCloseTo(expected, 3)
    })
  })

  describe('properties', () => {
    it('is 1 for identical strings', () => {
      fc.assert(fc.property(fc.string(), (s) => jaroWinkler(s, s) === 1))
    })

    it('is symmetric', () => {
      fc.assert(fc.property(fc.string(), fc.string(), (a, b) => jaroWinkler(a, b) === jaroWinkler(b, a)))
    })

    it('stays within 0 and 1', () => {
      fc.assert(
        fc.property(fc.string(), fc.string(), (a, b) => {
          const score = jaroWinkler(a, b)
          return score >= 0 && score <= 1
        }),
      )
    })
  })
})
