import { describe, expect, it } from 'vitest'

import { createLogger } from '../../logger'
import { PaymentPoster } from '../payment-poster'
import { RailEventHandler } from '../rail-event-handler'
import { InvalidPaymentTransitionError } from '../paymentErrors'
import { SepaReasonCode } from '../../rails/reason-codes'
import { PaymentStatus } from '../../types/constants'
import { PaymentEventType } from '../../types/evidence'
import { paymentIdSchema, railEventIdSchema } from '../../types/ids'
import { FUNDED_MINOR_UNITS, balances, buildHarness, sepaRequest } from './harness'

import type { MockRailOutcome } from '../../testing/mocks/mock-rail'

const AMOUNT = 10_000n

async function runPayment(outcome: MockRailOutcome): ReturnType<typeof buildHarness> {
  const harness = await buildHarness(() => outcome)
  await harness.service.createPayment(sepaRequest('k1', AMOUNT))
  harness.handler.start()
  await harness.rail.flush()
  await harness.handler.drain()
  return harness
}

describe('RailEventHandler', () => {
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
      const handler = new RailEventHandler({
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
      let delays = 0
      let signalFailed: () => void = () => undefined
      const failedOnce = new Promise<void>((resolve) => {
        signalFailed = resolve
      })
      handler.start()
      const submit = rail.submit.bind(rail)
      rail.submit = async (instruction): ReturnType<typeof submit> => {
        const result = await submit(instruction)
        await rail.flush()
        await failedOnce
        return result
      }
      const creating = service.createPayment(sepaRequest('k1', AMOUNT))
      await creating
      await handler.drain()
      expect(delays).toBeGreaterThan(0)
      expect(store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Settled])
      expect((await balances(ledger))['rail_settlement_sepa']).toBe(AMOUNT)
    })
  })

  describe('when an event keeps failing', () => {
    it('gives up after the attempts and leaves the ledger untouched', async () => {
      const harness = await buildHarness()
      const delays: number[] = []
      const handler = new RailEventHandler({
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
      await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      harness.rail.subscribe(() => undefined)
      await harness.store.transaction((tx) =>
        tx.updateStatus({ paymentId: paymentIdSchema.parse('payment-1'), status: PaymentStatus.Resolved }),
      )
      await harness.rail.flush()
      await handler.drain()
      expect(delays).toStrictEqual([100, 200, 400, 800, 1_600])
      expect((await balances(harness.ledger))['rail_settlement_sepa']).toBe(0n)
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
      const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }), 5)
      const open = harness.caseOpener.openCase.bind(harness.caseOpener)
      let hang = true
      harness.caseOpener.openCase = (paymentId): ReturnType<typeof open> =>
        hang ? new Promise(() => undefined) : open(paymentId)
      harness.handler.start()
      const payment = await harness.service.createPayment(sepaRequest('k1', AMOUNT))
      await harness.rail.flush()
      await harness.handler.drain()
      hang = false
      expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 0, casesConfirmed: 1 })
      expect(await harness.caseOpener.openCase(payment.id)).toMatchObject({ created: false })
    })
  })
})
