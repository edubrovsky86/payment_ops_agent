import { describe, expect, it } from 'vitest'

import pino from 'pino'

import { createLogger } from '../../../logger/logger'
import { PaymentPoster } from '../../postings/payment-postings'
import { RailEventService } from '../rail-event.service'
import { InvalidPaymentTransitionError } from '../../payment.errors'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import { PaymentStatus, PaymentEventType } from '../../../../contract/payments/payment.types'
import { paymentIdSchema, railEventIdSchema } from '../../../../contract/ids/entity-ids.types'
import { FUNDED_MINOR_UNITS, balances, buildHarness, sepaRequest } from '../../__tests__/payment-test-harness'

import type { RailEvent } from '../../../rails/rail-event.types'
import type { MockRailOutcome } from '../../../testing/mocks/mock-rail'

const AMOUNT = 10_000n

async function runPayment(outcome: MockRailOutcome): ReturnType<typeof buildHarness> {
  const harness = await buildHarness(() => outcome)

  await harness.service.createPayment(sepaRequest('k1', AMOUNT))
  harness.handler.start()
  await harness.rail.flush()
  await harness.handler.drain()

  return harness
}

describe('RailEventService', () => {
  describe('when the rail settles the payment', () => {
    it('moves the hold to rail settlement and opens no case', async () => {
      const { ledger, store, caseOpener } = await runPayment({ type: 'mockSettle' })

      expect(store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Settled])
      expect(store.payments()[0]?.settledAt).toBeDefined()

      expect(await balances(ledger)).toStrictEqual({
        customer_eur: FUNDED_MINOR_UNITS - AMOUNT,
        holds_sepa: 0n,
        suspense_sepa: 0n,
        rail_settlement_sepa: AMOUNT,
      })

      expect(await caseOpener.openCase(store.payments()[0]!.id)).toMatchObject({ created: true })
    })
  })

  describe('when the rail rejects the payment', () => {
    it('moves the hold to suspense, records the reason code and opens one case', async () => {
      const { ledger, store, caseOpener } = await runPayment({
        type: 'mockReject',
        reasonCode: SepaReasonCode.ClosedAccount,
      })

      const payment = store.payments()[0]!

      expect(payment.status).toBe(PaymentStatus.Failed)
      expect((await balances(ledger))['suspense_sepa']).toBe(AMOUNT)

      expect(store.events().find((event) => event.type === PaymentEventType.Failed)?.reasonCode).toBe(
        SepaReasonCode.ClosedAccount,
      )

      expect(await caseOpener.openCase(payment.id)).toMatchObject({ created: false })
    })

    it('does not post twice when the event is replayed, and still reports the one case', async () => {
      const { ledger, store, caseOpener, handler } = await runPayment({
        type: 'mockReject',
        reasonCode: SepaReasonCode.ClosedAccount,
      })

      const eventCount = store.events().length

      await handler.handle({
        type: 'railRejected',
        id: railEventIdSchema.parse(store.events().find((event) => event.type === PaymentEventType.Failed)?.id),
        paymentId: store.payments()[0]!.id,
        reasonCode: SepaReasonCode.ClosedAccount,
        occurredAt: new Date(0),
      })

      expect(store.events()).toHaveLength(eventCount)
      expect((await balances(ledger))['suspense_sepa']).toBe(AMOUNT)
      expect(await caseOpener.openCase(store.payments()[0]!.id)).toMatchObject({ created: false })
    })
  })

  describe('when a settled SEPA payment is returned', () => {
    it('moves the money from rail settlement to suspense', async () => {
      const { ledger, store } = await runPayment({
        type: 'mockSettleThenReturn',
        reasonCode: SepaReasonCode.ClosedAccount,
      })

      expect(store.payments()[0]?.status).toBe(PaymentStatus.Returned)

      expect(await balances(ledger)).toStrictEqual({
        customer_eur: FUNDED_MINOR_UNITS - AMOUNT,
        holds_sepa: 0n,
        suspense_sepa: AMOUNT,
        rail_settlement_sepa: 0n,
      })
    })
  })

  describe('when an event does not fit the payment status', () => {
    it('throws and leaves the payment as it was', async () => {
      const { handler, store, service, ledger } = await buildHarness()
      const payment = await service.createPayment(sepaRequest('k1', AMOUNT))

      await expect(
        handler.handle({
          type: 'railReturned',
          id: railEventIdSchema.parse('e-1'),
          paymentId: payment.id,
          reasonCode: SepaReasonCode.ClosedAccount,
          occurredAt: new Date(0),
        }),
      ).rejects.toThrow(InvalidPaymentTransitionError)

      expect(store.payments()[0]?.status).toBe(PaymentStatus.Submitted)
      expect((await balances(ledger))['suspense_sepa']).toBe(0n)
    })
  })

  describe('start', () => {
    it('stops listening when the returned function is called', async () => {
      const harness = await buildHarness()
      const stop = harness.handler.start()

      stop()
      await harness.service.createPayment(sepaRequest('k1'))
      await harness.rail.flush()
      await harness.handler.drain()

      expect(harness.store.events().map((event) => event.type)).toStrictEqual([
        PaymentEventType.Created,
        PaymentEventType.Submitted,
      ])
    })
  })

  describe('when an event arrives before the payment is marked submitted', () => {
    it('tries again until the payment is submitted', async () => {
      const harness = await buildHarness()
      const { service, rail, store, ledger } = harness
      let delays = 0
      let signalFailed: () => void = () => undefined
      let creating: Promise<unknown> = Promise.resolve()

      const failedOnce = new Promise<void>((resolve) => {
        signalFailed = resolve
      })

      const handler = new RailEventService({
        store,
        poster: new PaymentPoster(ledger),
        caseOpener: harness.caseOpener,
        rails: [rail],
        logger: createLogger('silent'),
        delay: async () => {
          delays += 1
          signalFailed()
          await creating
        },
      })

      handler.start()
      const submit = rail.submit.bind(rail)

      rail.submit = async (instruction): ReturnType<typeof submit> => {
        const result = await submit(instruction)

        await rail.flush()
        await failedOnce

        return result
      }

      creating = service.createPayment(sepaRequest('k1', AMOUNT))

      await creating
      await handler.drain()
      expect(delays).toBeGreaterThan(0)
      expect(store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Settled])
      expect((await balances(ledger))['rail_settlement_sepa']).toBe(AMOUNT)
    })
  })

  describe('when an event cannot be applied yet', () => {
    it('tries again, gives up after the attempts and keeps the event in the inbox', async () => {
      const harness = await buildHarness()
      const delays: number[] = []

      const handler = new RailEventService({
        store: harness.store,
        poster: new PaymentPoster(harness.ledger),
        caseOpener: harness.caseOpener,
        rails: [harness.rail],
        logger: createLogger('silent'),
        delay: (milliseconds) => {
          delays.push(milliseconds)
          return Promise.resolve()
        },
      })

      handler.start()
      const submit = harness.rail.submit.bind(harness.rail)

      harness.rail.submit = async (instruction): ReturnType<typeof submit> => {
        await submit(instruction)
        await harness.rail.flush()
        await handler.drain()

        throw new Error('rail did not answer')
      }

      const payment = await harness.service.createPayment(sepaRequest('k1', AMOUNT))

      expect(payment.status).toBe(PaymentStatus.Created)
      expect(delays).toStrictEqual([100, 200, 400, 800, 1_600])

      expect(harness.store.inboxStates()).toStrictEqual({
        'payment-1:accepted': 'applied',
        'payment-1:settled': 'pending',
      })

      expect((await balances(harness.ledger))['rail_settlement_sepa']).toBe(0n)
    })
  })

  describe('when an event can never be applied', () => {
    it('discards an event for an unknown payment without retrying', async () => {
      const harness = await buildHarness()

      const event: RailEvent = {
        type: 'railSettled',
        id: railEventIdSchema.parse('ghost:settled'),
        paymentId: paymentIdSchema.parse('ghost'),
        occurredAt: new Date(0),
      }

      await expect(harness.handler.handle(event)).resolves.toBeUndefined()
      expect(harness.store.inboxStates()).toStrictEqual({ 'ghost:settled': 'discarded' })
    })

    it('discards an event that cannot follow the payment status and posts nothing', async () => {
      const { handler, store, ledger } = await runPayment({
        type: 'mockReject',
        reasonCode: SepaReasonCode.ClosedAccount,
      })

      await handler.handle({
        type: 'railSettled',
        id: railEventIdSchema.parse('stale-settle'),
        paymentId: store.payments()[0]!.id,
        occurredAt: new Date(0),
      })

      expect(store.inboxStates()['stale-settle']).toBe('discarded')
      expect((await balances(ledger))['rail_settlement_sepa']).toBe(0n)
    })
  })

  describe('when the payment is already resolved', () => {
    it('does not open a case', async () => {
      const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }))
      let calls = 0

      harness.caseOpener.openCase = (): ReturnType<typeof harness.caseOpener.openCase> => {
        calls += 1
        return Promise.reject(new Error('case store down'))
      }

      const payment = await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      const events: RailEvent[] = []

      harness.rail.subscribe((event) => events.push(event))
      await harness.rail.flush()
      const rejected = events.find((event) => event.type === 'railRejected')!

      await expect(harness.handler.handle(rejected)).rejects.toThrow('case store down')

      await harness.store.transaction((tx) =>
        tx.updateStatus({ paymentId: payment.id, status: PaymentStatus.Resolved }),
      )

      await harness.handler.handle(rejected)
      expect(calls).toBe(1)
    })
  })

  describe('when the case opener fails or hangs', () => {
    it('retries a failing opener until the case exists', async () => {
      const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }))
      const open = harness.caseOpener.openCase.bind(harness.caseOpener)
      let calls = 0

      harness.caseOpener.openCase = (paymentId): ReturnType<typeof open> => {
        calls += 1
        return calls < 3 ? Promise.reject(new Error('case store down')) : open(paymentId)
      }

      harness.handler.start()
      await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      await harness.rail.flush()
      await harness.handler.drain()
      expect(calls).toBe(3)
      expect((await balances(harness.ledger))['suspense_sepa']).toBe(AMOUNT)
    })

    it('does not wait for a hung opener, and recovery opens the case later', async () => {
      const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }), {
        caseOpenTimeoutMs: 5,
      })
      const open = harness.caseOpener.openCase.bind(harness.caseOpener)
      let hang = true

      harness.caseOpener.openCase = (paymentId): ReturnType<typeof open> =>
        hang ? new Promise(() => undefined) : open(paymentId)

      harness.handler.start()
      const payment = await harness.service.createPayment(sepaRequest('k1', AMOUNT))

      await harness.rail.flush()
      await harness.handler.drain()
      hang = false
      expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 0, casesConfirmed: 1 })
      expect(await harness.caseOpener.openCase(payment.id)).toMatchObject({ created: false })
    })
  })

  describe('when the inbox insert fails', () => {
    function handlerFor(
      harness: Awaited<ReturnType<typeof buildHarness>>,
      lines: string[],
    ): {
      handler: RailEventService
      delays: number[]
    } {
      const delays: number[] = []

      const handler = new RailEventService({
        store: harness.store,
        poster: new PaymentPoster(harness.ledger),
        caseOpener: harness.caseOpener,
        rails: [harness.rail],
        logger: pino({ level: 'error' }, { write: (line: string) => void lines.push(line) }),
        delay: (milliseconds) => {
          delays.push(milliseconds)
          return Promise.resolve()
        },
      })

      handler.start()

      return { handler, delays }
    }

    it('tries again with a longer backoff and then applies the event', async () => {
      const harness = await buildHarness()
      const { handler, delays } = handlerFor(harness, [])
      const save = harness.store.saveInboundEvent.bind(harness.store)
      let calls = 0

      harness.store.saveInboundEvent = (event): ReturnType<typeof save> =>
        ++calls <= 2 ? Promise.reject(new Error('database down')) : save(event)

      await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      await harness.rail.flush()
      await handler.drain()
      expect(delays.slice(0, 2)).toStrictEqual([200, 400])
      expect(harness.store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Settled])
    })

    it('logs the lost event at error level when the insert never succeeds', async () => {
      const harness = await buildHarness()
      const lines: string[] = []
      const { handler, delays } = handlerFor(harness, lines)

      harness.store.saveInboundEvent = (): Promise<void> => Promise.reject(new Error('database down'))
      await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      await harness.rail.flush()
      await handler.drain()
      expect(delays.filter((milliseconds) => milliseconds >= 200)).toHaveLength(14)
      expect(lines.join('')).toContain('payment-1:accepted')
      expect(lines.join('')).toContain('Rail event lost')
      expect(harness.store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Submitted])
    })
  })
})
