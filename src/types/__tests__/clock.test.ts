import { describe, expect, it } from 'vitest'

import { createSystemClock } from '../clock'

describe('createSystemClock', () => {
  it('returns the current date', () => {
    const before = Date.now()

    expect(createSystemClock().now().getTime()).toBeGreaterThanOrEqual(before)
  })
})
