import { describe, expect, it } from 'vitest'

import { InvalidPaymentTransitionError } from '../errors'
import { SepaReasonCode } from '../../rails/reason-codes'
import { PaymentStatus } from '../../types/constants'
import { PaymentEventType } from '../../types/evidence'
import { railEventIdSchema } from '../../types/ids'
import { FUNDED_MINOR_UNITS, balances, buildHarness, sepaRequest } from './harness'

import type { MockRailOutcome } from '../../testing/mocks/mock-rail'

const AMOUNT = 10_000n

async function runPayment(outcome: MockRailOutcome): ReturnType<typeof buildHarness> {
  const harness = await buildHarness(() => outcome)
  await harness.service.createPayment(sepaRequest('k1', AMOUNT))
  harness.handler.start()
  await harness.rail.flush()
  await flushAsync()
  return harness
}

function flushAsync(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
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
      await flushAsync()
      expect(harness.store.events().map((event) => event.type)).toStrictEqual([
        PaymentEventType.Created,
        PaymentEventType.Submitted,
      ])
    })
  })
})
