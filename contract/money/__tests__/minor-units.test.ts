import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { minorUnitsSchema, positiveMinorUnitsSchema } from '../minor-units'

describe('minorUnitsSchema', () => {
  it('decodes a decimal string to bigint and encodes it back', () => {
    const decoded = minorUnitsSchema.parse('9007199254740993')

    expect(decoded).toBe(9_007_199_254_740_993n)
    expect(z.encode(minorUnitsSchema, decoded)).toBe('9007199254740993')
  })

  it('rejects numbers, decimals and text', () => {
    expect(minorUnitsSchema.safeParse(12).success).toBe(false)
    expect(minorUnitsSchema.safeParse('1.5').success).toBe(false)
    expect(minorUnitsSchema.safeParse('abc').success).toBe(false)
  })
})

describe('positiveMinorUnitsSchema', () => {
  it('accepts amounts above zero only', () => {
    expect(positiveMinorUnitsSchema.safeParse('1').success).toBe(true)
    expect(positiveMinorUnitsSchema.safeParse('0').success).toBe(false)
    expect(positiveMinorUnitsSchema.safeParse('-5').success).toBe(false)
  })
})

describe('minorUnitsSchema canonical form', () => {
  it('rejects -0, leading zeros and a plus sign', () => {
    for (const text of ['-0', '007', '-007', '+5', '00', '']) {
      expect(minorUnitsSchema.safeParse(text).success, text).toBe(false)
    }
    expect(minorUnitsSchema.safeParse('0').success).toBe(true)
  })

  it('accepts exactly the signed 64-bit range and round-trips its edges', () => {
    const max = '9223372036854775807'
    const min = '-9223372036854775808'

    expect(z.encode(minorUnitsSchema, minorUnitsSchema.parse(max))).toBe(max)
    expect(z.encode(minorUnitsSchema, minorUnitsSchema.parse(min))).toBe(min)
    expect(minorUnitsSchema.safeParse('9223372036854775808').success).toBe(false)
    expect(minorUnitsSchema.safeParse('-9223372036854775809').success).toBe(false)
  })
})
