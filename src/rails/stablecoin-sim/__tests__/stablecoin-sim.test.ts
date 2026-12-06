import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { MockClock } from '../../../testing/mocks/mock-clock'
import { describeRailContract } from '../../../testing/mocks/contracts/rail-contract'
import { RailName, STABLECOIN_CONFIRMATIONS, StablecoinNetwork } from '../../../../contract/rails/rail-types'
import { paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { StablecoinReasonCode } from '../../../../contract/rails/reason-codes'
import { RefusalReason } from '../../rail.types'
import { RailEventType } from '../../rail-event.types'
import {
  DEFAULT_CONFIRMATION_INTERVAL_MS,
  parseStablecoinScenario,
  loadStablecoinScenario,
} from '../stablecoin-scenario'
import { StablecoinSim } from '../stablecoin-sim'

import type { RailContractFixture } from '../../../testing/mocks/contracts/rail-contract'
import type { RailInstruction } from '../../rail.types'
import type { RailEvent } from '../../rail-event.types'

const DEFAULT_SCENARIO_PATH = fileURLToPath(new URL('../../../../scenarios/stablecoin/default.json', import.meta.url))
const ADDRESS = '0x2222222222222222222222222222222222222222'
const FLAGGED = '0x3333333333333333333333333333333333333333'
const BASE_ONLY = '0x4444444444444444444444444444444444444444'
const DROPPED_ID = 'dropped'
const SCENARIO = parseStablecoinScenario({
  flaggedAddresses: [FLAGGED],
  networkAddresses: { [StablecoinNetwork.Base]: [BASE_ONLY] },
  droppedPayments: [DROPPED_ID],
})

function instruction(
  paymentId: string,
  creditor: { account: string; network?: string } = { account: ADDRESS },
): RailInstruction {
  return {
    paymentId: paymentIdSchema.parse(paymentId),
    amount: toMinorUnits(1_500_000n),
    currency: Currency.Usdc,
    debtor: {
      name: 'Alice',
      account: '0x1010101010101010101010101010101010101010',
      network: StablecoinNetwork.Ethereum,
    },
    creditor: { name: 'Bob', network: StablecoinNetwork.Ethereum, ...creditor },
    remittanceText: 'invoice 1',
  }
}

function createSim(): { sim: StablecoinSim; clock: MockClock } {
  const clock = new MockClock()
  return { sim: new StablecoinSim({ clock, scenario: SCENARIO }), clock }
}

function collect(sim: StablecoinSim): RailEvent[] {
  const events: RailEvent[] = []

  sim.subscribe((event) => events.push(event))

  return events
}

async function advanceConfirmations(clock: MockClock, sim: StablecoinSim, count: number): Promise<void> {
  clock.advance(count * DEFAULT_CONFIRMATION_INTERVAL_MS)
  await sim.deliverDue()
}

describeRailContract('StablecoinSim', (): Promise<RailContractFixture> => {
  const { sim, clock } = createSim()
  return Promise.resolve({
    rail: sim,
    settleAll: () => advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS),
    instruction: (id) => instruction(id),
    rejectedInstruction: (id) => instruction(id, { account: FLAGGED }),
    refusedInstruction: (id) => instruction(id, { account: 'not-an-address' }),
  })
})

describe('StablecoinSim', () => {
  describe('confirmations', () => {
    it('settles only after the last confirmation, and counts them with the clock', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('p1'))
      await sim.deliverDue()
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS - 1)
      const midway = sim.transferOf(paymentIdSchema.parse('p1'))

      await advanceConfirmations(clock, sim, 1)

      expect(midway).toMatchObject({ confirmations: STABLECOIN_CONFIRMATIONS - 1, final: false })
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])

      expect(sim.transferOf(paymentIdSchema.parse('p1'))).toMatchObject({
        confirmations: STABLECOIN_CONFIRMATIONS,
        final: true,
      })
    })

    it('never emits another event after finality', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('p1'))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS * 10)

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
    })

    it('has no on-chain transfer for a payment that was never submitted', () => {
      expect(createSim().sim.transferOf(paymentIdSchema.parse('unknown'))).toBeUndefined()
    })
  })

  describe('delivery', () => {
    it('keeps delivering other payments when a listener throws, and redelivers the failed one in order', async () => {
      const { sim, clock } = createSim()
      const seen: string[] = []
      let failOn: string | undefined = 'p1:accepted'

      sim.subscribe((event) => {
        if (event.id === failOn) throw new Error('listener down')
        seen.push(event.id)
      })

      await sim.submit(instruction('p1'))
      await sim.submit(instruction('p2'))
      clock.advance(DEFAULT_CONFIRMATION_INTERVAL_MS * STABLECOIN_CONFIRMATIONS)

      const failed = await sim.deliverDue().catch((error: unknown) => error)

      failOn = undefined
      await sim.deliverDue()

      expect(failed).toBeInstanceOf(AggregateError)
      expect(seen).toStrictEqual(['p2:accepted', 'p2:settled', 'p1:accepted', 'p1:settled'])
    })

    it('delivers events of different payments oldest first', async () => {
      const { sim, clock } = createSim()
      const ids: string[] = []

      sim.subscribe((event) => ids.push(event.id))
      await sim.submit(instruction('early'))
      clock.advance(DEFAULT_CONFIRMATION_INTERVAL_MS)
      await sim.submit(instruction('late'))

      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(ids).toStrictEqual(['early:accepted', 'late:accepted', 'early:settled', 'late:settled'])
    })
  })

  describe('rejections', () => {
    it.each([
      ['flagged address', instruction('p1', { account: FLAGGED }), StablecoinReasonCode.AddressFlagged],
      [
        'wrong network',
        instruction('p1', { account: BASE_ONLY, network: StablecoinNetwork.Ethereum }),
        StablecoinReasonCode.WrongNetwork,
      ],
      ['dropped transaction', instruction(DROPPED_ID), StablecoinReasonCode.Unconfirmed],
    ])('rejects a %s before finality', async (_label, payment, reasonCode) => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(payment)
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS * 2)

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railRejected'])
      expect(events[1]).toMatchObject({ reasonCode })
      expect(sim.transferOf(payment.paymentId)).toMatchObject({ final: false })
    })

    it('accepts the address on the network it belongs to', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('p1', { account: BASE_ONLY, network: StablecoinNetwork.Base }))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
    })

    it('compares addresses without case', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('p1', { account: `0x${FLAGGED.slice(2).toUpperCase()}` }))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(events[1]).toMatchObject({ reasonCode: StablecoinReasonCode.AddressFlagged })
    })
  })

  describe('refusals before broadcast', () => {
    it.each([
      ['a malformed address', { account: '0x123' }],
      ['an unknown network', { account: ADDRESS, network: 'dogechain' }],
    ])('refuses %s with invalid_address and keeps no transfer', async (_label, creditor) => {
      const { sim } = createSim()

      const result = await sim.submit(instruction('p1', creditor))

      expect(result).toStrictEqual({ type: 'railRefused', reason: RefusalReason.InvalidAddress })
      expect(sim.transferOf(paymentIdSchema.parse('p1'))).toBeUndefined()
    })

    it('throws for a currency other than USDC', async () => {
      const { sim } = createSim()

      await expect(sim.submit({ ...instruction('p1'), currency: Currency.Eur })).rejects.toThrow('only moves USDC')
    })
  })

  describe('on-chain amounts', () => {
    it('settles a payment on the 18-decimal network', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('bnb', { account: ADDRESS, network: StablecoinNetwork.Bnb }))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
    })

    it('keeps the raw amount in the token decimals of the network', async () => {
      const { sim } = createSim()

      await sim.submit(instruction('eth'))
      await sim.submit(instruction('bnb', { account: ADDRESS, network: StablecoinNetwork.Bnb }))

      expect(sim.transferOf(paymentIdSchema.parse('eth'))?.rawAmount).toBe(1_500_000n)
      expect(sim.transferOf(paymentIdSchema.parse('bnb'))?.rawAmount).toBe(1_500_000_000_000_000_000n)
    })
  })

  describe('default scenario', () => {
    it.each([
      [
        'a flagged address',
        { account: '0xBAD0000000000000000000000000000000000bad', network: StablecoinNetwork.Base },
        StablecoinReasonCode.AddressFlagged,
      ],
      [
        'an address pinned to Base used on Ethereum',
        { account: '0x1111111111111111111111111111111111111111', network: StablecoinNetwork.Ethereum },
        StablecoinReasonCode.WrongNetwork,
      ],
    ])('rejects %s', async (_label, creditor, reasonCode) => {
      const clock = new MockClock()
      const sim = new StablecoinSim({ clock, scenario: await loadStablecoinScenario(DEFAULT_SCENARIO_PATH) })
      const events = collect(sim)

      await sim.submit(instruction('p1', creditor))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(events[1]).toMatchObject({ type: 'railRejected', reasonCode })
    })

    it('settles an address on each network the registry lists it on, and nowhere else', async () => {
      const clock = new MockClock()
      const sim = new StablecoinSim({ clock, scenario: await loadStablecoinScenario(DEFAULT_SCENARIO_PATH) })
      const events = collect(sim)

      await sim.submit(instruction('eth', { account: ADDRESS, network: StablecoinNetwork.Ethereum }))
      await sim.submit(instruction('base', { account: ADDRESS, network: StablecoinNetwork.Base }))
      await sim.submit(instruction('bnb', { account: ADDRESS, network: StablecoinNetwork.Bnb }))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(
        events.filter((event) => event.type !== RailEventType.RailAccepted).map((event) => event.id),
      ).toStrictEqual(['bnb:rejected', 'eth:settled', 'base:settled'])
    })
  })

  describe('idempotency', () => {
    it('returns the first result when the same payment is submitted with a different instruction', async () => {
      const { sim } = createSim()

      await sim.submit(instruction('p1'))
      const again = await sim.submit(instruction('p1', { account: 'not-an-address' }))

      expect(again).toStrictEqual({ type: 'railSubmitted' })
    })

    it('gives stable event ids and emits once for a payment submitted twice', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)

      await sim.submit(instruction('p1'))
      await sim.submit(instruction('p1'))
      await advanceConfirmations(clock, sim, STABLECOIN_CONFIRMATIONS)

      expect(events.map((event) => event.id)).toStrictEqual(['p1:accepted', 'p1:settled'])
    })
  })

  it('is the stablecoin rail', () => {
    expect(createSim().sim.name).toBe(RailName.Stablecoin)
  })
})
