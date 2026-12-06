import { describe, expect, it } from 'vitest'

import { reasonCodeSchema } from '../../../../contract/rails/reason-codes'
import type { Rail, RailInstruction } from '../../../rails/rail.types'
import type { RailEvent, RailRejected } from '../../../rails/rail-event.types'
import { paymentIdSchema } from '../../../../contract/ids/entity-ids.types'

/** A rail plus a way to let its pending events happen (`flush` for the mock, advancing the clock for a simulator). */
export interface RailContractFixture {
  readonly rail: Rail
  /** Makes every event the rail has scheduled arrive. */
  readonly settleAll: () => Promise<void>
  /** A valid instruction for this rail, with the given payment id. A payment that settles. */
  readonly instruction: (paymentId: string) => RailInstruction
  /** An instruction the rail accepts and then rejects with a reason code. */
  readonly rejectedInstruction: (paymentId: string) => RailInstruction
  /** An instruction the rail refuses before it leaves (invalid address, missed cut-off). */
  readonly refusedInstruction: (paymentId: string) => RailInstruction
  /** SEPA only: an instruction that settles and is then returned. Leave out on rails without returns. */
  readonly returnedInstruction?: (paymentId: string) => RailInstruction
}

function collect(rail: Rail): RailEvent[] {
  const events: RailEvent[] = []

  rail.subscribe((event) => events.push(event))

  return events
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

    it('gives railRejected a valid reason code after railAccepted', async () => {
      const f = await createFixture()
      const events = collect(f.rail)

      await f.rail.submit(f.rejectedInstruction('p1'))
      await f.settleAll()

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railRejected'])
      expect(reasonCodeSchema.safeParse((events[1] as RailRejected).reasonCode).success).toBe(true)
    })

    it('refuses a payment that cannot leave, emits nothing, and refuses again on resubmit', async () => {
      const f = await createFixture()
      const events = collect(f.rail)

      const first = await f.rail.submit(f.refusedInstruction('p1'))
      const again = await f.rail.submit(f.refusedInstruction('p1'))

      await f.settleAll()

      expect(first.type).toBe('railRefused')
      expect(again).toStrictEqual(first)
      expect(events).toStrictEqual([])
    })

    it('gives the same event ids when the same payment is sent to a fresh rail', async () => {
      const first = await createFixture()
      const second = await createFixture()
      const firstEvents = collect(first.rail)
      const secondEvents = collect(second.rail)

      for (const f of [first, second]) {
        await f.rail.submit(f.rejectedInstruction('p1'))
        await f.settleAll()
      }

      expect(firstEvents.map((event) => event.id)).toStrictEqual(secondEvents.map((event) => event.id))
    })

    it('returns a settled payment when the rail supports returns', async () => {
      const f = await createFixture()
      if (!f.returnedInstruction) return

      const events = collect(f.rail)

      await f.rail.submit(f.returnedInstruction('p1'))
      await f.settleAll()

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled', 'railReturned'])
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
