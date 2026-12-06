import { describe, expect, it } from 'vitest'

import type { Clock } from '../../../clock/clock'

/**
 * Registers the contract every `Clock` must pass.
 * @param name - name of the implementation under test
 * @param createClock - builds a clock
 */
export function describeClockContract(name: string, createClock: () => Clock): void {
  describe(`${name} clock contract`, () => {
    it('returns a valid date that never goes backwards', () => {
      const clock = createClock()
      const first = clock.now()
      const second = clock.now()

      expect(Number.isNaN(first.getTime())).toBe(false)
      expect(second.getTime()).toBeGreaterThanOrEqual(first.getTime())
    })
  })
}
