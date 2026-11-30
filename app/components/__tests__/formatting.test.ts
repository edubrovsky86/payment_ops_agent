import { describe, expect, it } from 'vitest'

import { formatAge, formatTimestamp } from '../formatTime'
import { humanizeKey } from '../humanizeKey'

const now = new Date('2026-03-02T10:15:00.000Z')

describe('formatAge', () => {
  it.each([
    ['2026-03-02T10:11:00.000Z', '4m'],
    ['2026-03-02T07:15:00.000Z', '3h'],
    ['2026-02-28T10:15:00.000Z', '2d'],
    ['2026-03-02T10:20:00.000Z', '0m'],
  ])('formats %s as %s', (createdAt, expected) => {
    expect(formatAge(createdAt, now)).toBe(expected)
  })
})

describe('formatTimestamp', () => {
  it('formats an ISO timestamp in UTC to the minute', () => {
    expect(formatTimestamp('2026-03-02T10:15:42.000Z')).toBe('2026-03-02 10:15 UTC')
  })
})

describe('humanizeKey', () => {
  it('turns a camelCase key into a label', () => {
    expect(humanizeKey('creditorName')).toBe('Creditor name')
  })
})
