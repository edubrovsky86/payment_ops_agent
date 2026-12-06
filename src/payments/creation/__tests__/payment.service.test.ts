import { describe, expect, it, vi } from 'vitest'

import { ConflictError, ValidationError } from '../../../../contract/errors/app.errors'
import { PaymentStatus, PaymentEventType } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/rail-types'
import { RefusalReason } from '../../../rails/rail.types'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import { createLogger } from '../../../logger/logger'
import { accountIdSchema, paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { PaymentPoster } from '../../postings/payment-postings'
import { PaymentService } from '../payment.service'
import { InternalEventKind } from '../payment.service'
import { InsufficientFundsError } from '../../payment.errors'
import { MAX_OPEN_CASES } from '../open-case-budget'
import type { MockRailOutcome } from '../../../testing/mocks/mock-rail'
import { FUNDED_MINOR_UNITS, balances, buildHarness, sepaRequest } from '../../__tests__/payment-test-harness'

/** Payments a batch would add, for the up-front budget check. */
const BATCH = 30

describe('PaymentService', () => {
  describe('createPayment', () => {
    describe('when the account has enough money', () => {
      it('holds the amount, submits the payment and records the events', async () => {
        const { service, ledger, store } = await buildHarness()
        const payment = await service.createPayment(sepaRequest('k1'))

        expect(payment.status).toBe(PaymentStatus.Submitted)

        expect(await balances(ledger)).toStrictEqual({
          customer_eur: FUNDED_MINOR_UNITS - 10_000n,
          holds_sepa: 10_000n,
          suspense_sepa: 0n,
          rail_settlement_sepa: 0n,
        })

        expect(store.events().map((event) => [event.id, event.type])).toStrictEqual([
          [`${payment.id}:created`, PaymentEventType.Created],
          [`${payment.id}:submitted`, PaymentEventType.Submitted],
        ])
      })
    })

    describe('when sanctions screening matches a party', () => {
      it.each([
        ['the creditor name', { creditor: { name: 'Viktor Morozoff', account: 'DE00000000000000000001' } }],
        ['the debtor name', { debtor: { name: 'Northern Star Trading Co', account: 'DE00000000000000000099' } }],
      ])('rejects on %s before the hold: no posting, no rail call, the same answer on a replay', async (_n, party) => {
        const { service, ledger, store, rail } = await buildHarness()
        const submit = vi.spyOn(rail, 'submit')
        store.setOpenCases(MAX_OPEN_CASES)

        const first = await service.createPaymentOutcome({ ...sepaRequest('k1'), ...party })
        const replay = await service.createPaymentOutcome({ ...sepaRequest('k1'), ...party })

        expect(first.payment.status).toBe(PaymentStatus.Rejected)
        expect(replay).toStrictEqual({ payment: first.payment, created: false })
        expect(submit).not.toHaveBeenCalled()

        expect(await balances(ledger)).toStrictEqual({
          customer_eur: FUNDED_MINOR_UNITS,
          holds_sepa: 0n,
          suspense_sepa: 0n,
          rail_settlement_sepa: 0n,
        })

        expect(store.events().map((event) => [event.id, event.type])).toStrictEqual([
          [`${first.payment.id}:screened`, PaymentEventType.Rejected],
        ])
      })

      it('refuses a listed party even when the balance could not cover the amount', async () => {
        const { service } = await buildHarness()
        const listed = { creditor: { name: 'Victor Morozov', account: 'DE00000000000000000001' } }

        const payment = await service.createPayment({ ...sepaRequest('k1', FUNDED_MINOR_UNITS + 1n), ...listed })

        expect(payment.status).toBe(PaymentStatus.Rejected)
      })
    })

    describe('when the open-case budget is used up', () => {
      it('refuses a new key with a conflict and stores nothing, but answers a replay', async () => {
        const { service, ledger, store } = await buildHarness()
        const first = await service.createPayment(sepaRequest('k1'))
        store.setOpenCases(MAX_OPEN_CASES - 1)

        await expect(service.createPayment(sepaRequest('k2'))).rejects.toThrow(/limit 50/)
        expect(await service.createPayment(sepaRequest('k1'))).toStrictEqual(first)
        expect(store.payments().map((payment) => payment.idempotencyKey)).toStrictEqual(['k1'])
        expect((await balances(ledger))['holds_sepa']).toBe(10_000n)
      })

      it('creates the payment that fills the last place', async () => {
        const { service, store } = await buildHarness()
        store.setOpenCases(MAX_OPEN_CASES - 1)

        expect((await service.createPayment(sepaRequest('k1'))).status).toBe(PaymentStatus.Submitted)
      })
    })

    describe('when the same idempotency key arrives again', () => {
      it('returns the same payment and holds once', async () => {
        const { service, ledger, store } = await buildHarness()
        const first = await service.createPayment(sepaRequest('k1'))
        const second = await service.createPayment(sepaRequest('k1'))

        expect(second).toStrictEqual(first)
        expect(store.payments()).toHaveLength(1)
        expect((await balances(ledger))['holds_sepa']).toBe(10_000n)
      })

      it('rejects a different request under the same key', async () => {
        const { service } = await buildHarness()

        await service.createPayment(sepaRequest('k1'))
        await expect(service.createPayment(sepaRequest('k1', 5_000n))).rejects.toThrow(ConflictError)
      })
    })

    describe('when the balance is too low', () => {
      it('posts nothing and stores no payment', async () => {
        const { service, ledger, store } = await buildHarness()

        await expect(service.createPayment(sepaRequest('k1', FUNDED_MINOR_UNITS + 1n))).rejects.toThrow(
          InsufficientFundsError,
        )

        expect(store.payments()).toStrictEqual([])
        expect((await balances(ledger))['holds_sepa']).toBe(0n)
      })
    })

    describe('when the currency is not the rail currency', () => {
      it('is a validation error', async () => {
        const { service } = await buildHarness()
        await expect(service.createPayment({ ...sepaRequest('k1'), currency: Currency.Usdc })).rejects.toThrow(
          ValidationError,
        )
      })
    })

    describe('when no rail is configured for the payment', () => {
      it('is a validation error', async () => {
        const { service } = await buildHarness()
        await expect(service.createPayment({ ...sepaRequest('k1'), rail: RailName.Stablecoin })).rejects.toThrow(
          ValidationError,
        )
      })
    })

    describe('when the rail refuses the payment', () => {
      it('releases the hold and rejects the payment', async () => {
        const { service, ledger, store } = await buildHarness(() => ({
          type: 'mockRefuse',
          reason: RefusalReason.CutoffMissed,
        }))

        const payment = await service.createPayment(sepaRequest('k1'))

        expect(payment.status).toBe(PaymentStatus.Rejected)

        expect(await balances(ledger)).toStrictEqual({
          customer_eur: FUNDED_MINOR_UNITS,
          holds_sepa: 0n,
          suspense_sepa: 0n,
          rail_settlement_sepa: 0n,
        })

        expect(store.events().map((event) => event.type)).toStrictEqual([
          PaymentEventType.Created,
          PaymentEventType.Rejected,
        ])
      })
    })

    describe('when the rail throws', () => {
      it('returns the payment in created and sends it again on the next request with the same key', async () => {
        const { service, rail, ledger } = await buildHarness()
        const submit = rail.submit.bind(rail)
        let calls = 0

        rail.submit = (instruction): ReturnType<typeof submit> => {
          calls += 1
          return calls === 1 ? Promise.reject(new Error('rail down')) : submit(instruction)
        }

        const first = await service.createPayment(sepaRequest('k1'))

        expect(first.status).toBe(PaymentStatus.Created)
        expect((await balances(ledger))['holds_sepa']).toBe(10_000n)
        const second = await service.createPayment(sepaRequest('k1'))

        expect(second).toMatchObject({ id: first.id, status: PaymentStatus.Submitted })
      })
    })

    describe('when the rail does not answer in time', () => {
      it('gives up at the timeout and leaves the payment in created', async () => {
        const harness = await buildHarness()

        harness.rail.submit = (): ReturnType<typeof harness.rail.submit> => new Promise(() => undefined)

        const service = new PaymentService({
          store: harness.store,
          poster: new PaymentPoster(harness.ledger),
          accounts: harness.ledger,
          rails: [harness.rail],
          clock: harness.clock,
          logger: createLogger('silent'),
          railSubmitTimeoutMs: 5,
        })

        const payment = await service.createPayment(sepaRequest('k1'))

        expect(payment.status).toBe(PaymentStatus.Created)
      })
    })

    describe('when the request is invalid', () => {
      it.each([
        ['a zero amount', { amount: toMinorUnits(0n) }],
        ['a negative amount', { amount: toMinorUnits(-5n) }],
        ['an unknown account', { debitAccountId: accountIdSchema.parse('nobody') }],
        ['an amount beyond a bigint column', { amount: toMinorUnits(2n ** 63n) }],
        ['a payment to resend that does not exist', { resendsPaymentId: paymentIdSchema.parse('nope') }],
        ['a system account', { debitAccountId: accountIdSchema.parse('holds_sepa') }],
      ])('rejects %s before anything is stored', async (_label, change) => {
        const { service, store, ledger } = await buildHarness()

        await expect(service.createPayment({ ...sepaRequest('k1'), ...change })).rejects.toThrow()
        expect(store.payments()).toStrictEqual([])
        expect((await balances(ledger))['holds_sepa']).toBe(0n)
      })
    })
  })

  describe('internal event ids', () => {
    it('never collide with the ids the rails give their events', async () => {
      const kinds = Object.values(InternalEventKind)

      const outcomes: MockRailOutcome[] = [
        { type: 'mockSettle' },
        { type: 'mockSettleThenReturn', reasonCode: SepaReasonCode.ClosedAccount },
        { type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount },
      ]

      for (const outcome of outcomes) {
        const { service, rail } = await buildHarness(() => outcome)
        const ids: string[] = []

        rail.subscribe((event) => ids.push(event.id))
        await service.createPayment(sepaRequest('k1'))
        await rail.flush()
        expect(ids.length).toBeGreaterThan(0)

        for (const id of ids) expect(kinds.map((kind) => `payment-1:${kind}`)).not.toContain(id)
      }
    })
  })
  describe('assertRoomFor', () => {
    const batch = Array.from({ length: BATCH }, (_, index) => `batch-${index}`)

    it('passes while the open work plus the new payments fits the budget', async () => {
      const { service, store } = await buildHarness()
      store.setOpenCases(MAX_OPEN_CASES - BATCH)

      await expect(service.assertRoomFor(batch)).resolves.toBeUndefined()
    })

    it('refuses with a conflict when the new payments would pass the budget', async () => {
      const { service, store } = await buildHarness()
      await service.createPayment(sepaRequest('k1'))
      store.setOpenCases(MAX_OPEN_CASES - BATCH)

      await expect(service.assertRoomFor(batch)).rejects.toBeInstanceOf(ConflictError)
    })

    it('does not count payments whose keys are already stored', async () => {
      const { service, store } = await buildHarness()
      await service.createPayment(sepaRequest('batch-0'))
      store.setOpenCases(MAX_OPEN_CASES - BATCH)

      await expect(service.assertRoomFor(batch)).resolves.toBeUndefined()
    })
  })
})
