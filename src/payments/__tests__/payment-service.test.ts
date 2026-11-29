import { describe, expect, it } from 'vitest'

import { ConflictError, ValidationError } from '../../errors'
import { PaymentStatus, RailName } from '../../types/constants'
import { PaymentEventType } from '../../types/evidence'
import { RefusalReason } from '../../rails/types'
import { Currency } from '../../types/money'
import { InsufficientFundsError } from '../errors'
import { FUNDED_MINOR_UNITS, balances, buildHarness, sepaRequest } from './harness'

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

    describe('when a repeated request finds a payment the rail never took', () => {
      it('sends it again', async () => {
        const { service, rail } = await buildHarness()
        const submit = rail.submit.bind(rail)
        let calls = 0
        rail.submit = (instruction): ReturnType<typeof submit> => {
          calls += 1
          return calls === 1 ? Promise.reject(new Error('rail down')) : submit(instruction)
        }
        await expect(service.createPayment(sepaRequest('k1'))).rejects.toThrow('rail down')
        const payment = await service.createPayment(sepaRequest('k1'))
        expect(payment.status).toBe(PaymentStatus.Submitted)
      })
    })
  })
})
