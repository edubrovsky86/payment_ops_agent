import { describe, expect, it } from 'vitest'

import { MockClock } from '../../../testing/mocks'
import { describeRailContract } from '../../../testing/mocks/contracts'
import type { RailContractFixture } from '../../../testing/mocks/contracts'
import { RailName } from '../../../types/constants'
import { paymentIdSchema } from '../../../types/ids'
import { Currency, toMinorUnits } from '../../../types/money'
import { StablecoinReasonCode } from '../../reason-codes'
import type { RailEvent, RailInstruction } from '../../types'
import { RefusalReason } from '../../types'
import { DEFAULT_CONFIRMATION_INTERVAL_MS, STABLECOIN_CONFIRMATIONS, StablecoinNetwork } from '../constants'
import { StablecoinSim } from '../stablecoin-sim'
import { parseStablecoinScenario } from '../scenario'

const ADDRESS = '0x2222222222222222222222222222222222222222'
const FLAGGED = '0x3333333333333333333333333333333333333333'
const BASE_ONLY = '0x4444444444444444444444444444444444444444'
const DROPPED_ID = 'dropped'
const SCENARIO = parseStablecoinScenario({
  flaggedAddresses: [FLAGGED],
  addressNetworks: { [BASE_ONLY]: StablecoinNetwork.Base },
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

  describe('listeners', () => {
    it('redelivers an event on the next call when a listener throws', async () => {
      const { sim, clock } = createSim()
      const events = collect(sim)
      let fail = true
      sim.subscribe(() => {
        if (fail) throw new Error('listener down')
      })
      await sim.submit(instruction('p1'))
      clock.advance(1)

      await expect(sim.deliverDue()).rejects.toThrow('listener down')
      fail = false
      await sim.deliverDue()

      expect(events.map((event) => event.id)).toStrictEqual(['p1:accepted', 'p1:accepted'])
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
    it('keeps the raw amount in the token decimals of the network', async () => {
      const { sim } = createSim()

      await sim.submit(instruction('eth'))
      await sim.submit(instruction('bnb', { account: ADDRESS, network: StablecoinNetwork.Bnb }))

      expect(sim.transferOf(paymentIdSchema.parse('eth'))?.rawAmount).toBe(1_500_000n)
      expect(sim.transferOf(paymentIdSchema.parse('bnb'))?.rawAmount).toBe(1_500_000_000_000_000_000n)
    })
  })

  describe('idempotency', () => {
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
