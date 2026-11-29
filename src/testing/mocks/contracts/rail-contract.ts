import { describe, expect, it } from 'vitest'

import type { Rail, RailEvent, RailInstruction } from '../../../rails/types'
import { paymentIdSchema } from '../../../types/ids'

/** A rail plus a way to let its pending events happen (`flush` for the mock, advancing the clock for a simulator). */
export interface RailContractFixture {
  readonly rail: Rail
  /** Makes every event the rail has scheduled arrive. */
  readonly settleAll: () => Promise<void>
  /** A valid instruction for this rail, with the given payment id. A payment that settles. */
  readonly instruction: (paymentId: string) => RailInstruction
}

/**
 * Registers the contract every `Rail` must pass, the mock and the simulators.
 * @param name - name of the implementation under test
 * @param createFixture - builds a fresh rail for each test
 */
export function describeRailContract(name: string, createFixture: () => Promise<RailContractFixture>): void {
  describe(`${name} rail contract`, () => {
    it('accepts a valid payment, then gives railAccepted before one terminal event', async () => {
      const f = await createFixture()
      const events = collect(f.rail)

      const result = await f.rail.submit(f.instruction('p1'))
      await f.settleAll()

      expect(result).toStrictEqual({ type: 'railSubmitted' })
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
      expect(events.every((event) => event.paymentId === paymentIdSchema.parse('p1'))).toBe(true)
      expect(new Set(events.map((event) => event.id)).size).toBe(events.length)
    })

    it('ignores a second submit of the same payment', async () => {
      const f = await createFixture()
      const events = collect(f.rail)

      await f.rail.submit(f.instruction('p1'))
      const again = await f.rail.submit(f.instruction('p1'))
      await f.settleAll()

      expect(again).toStrictEqual({ type: 'railSubmitted' })
      expect(events).toHaveLength(2)
    })

    it('stops delivering events after unsubscribe', async () => {
      const f = await createFixture()
      const events: RailEvent[] = []
      const unsubscribe = f.rail.subscribe((event) => events.push(event))

      unsubscribe()
      await f.rail.submit(f.instruction('p1'))
      await f.settleAll()

      expect(events).toStrictEqual([])
    })
  })
}

function collect(rail: Rail): RailEvent[] {
  const events: RailEvent[] = []
  rail.subscribe((event) => events.push(event))
  return events
}
