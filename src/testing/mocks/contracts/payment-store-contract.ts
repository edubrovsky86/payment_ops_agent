import { describe, expect, it } from 'vitest'

import { PaymentNotFoundError } from '../../../payments/payment.errors'
import { RailEventType } from '../../../rails/rail-event.types'
import { PaymentEventType, PaymentStatus } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/rail-types'
import { paymentIdSchema, railEventIdSchema } from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'

import type { CreatePaymentRequest, PaymentRecord } from '../../../payments/payment-record.types'
import type { PaymentStore } from '../../../payments/payment-store.types'
import type { RailEvent } from '../../../rails/rail-event.types'
import type { AccountId } from '../../../../contract/ids/entity-ids.types'
import type { MinorUnits } from '../../../../contract/money/minor-units'

/** Before any payment or inbox event the contract stores, whatever clock the store uses. */
const LONG_AGO = new Date('2000-01-01T00:00:00.000Z')
/** After any payment or inbox event the contract stores. */
const FAR_AHEAD = new Date('2999-01-01T00:00:00.000Z')
const SETTLED_AT = new Date('2026-02-03T04:05:06.789Z')
const LIST_LIMIT = 10

/** A store and a EUR customer account it can debit, holding `balance`. */
export interface PaymentStoreContractFixture {
  readonly store: PaymentStore
  readonly accountId: AccountId
  readonly balance: MinorUnits
}

/** A well-formed id no payment has. */
const UNKNOWN_PAYMENT = paymentIdSchema.parse('00000000-0000-4000-8000-000000000000')

function requestFor(f: PaymentStoreContractFixture, idempotencyKey: string): CreatePaymentRequest {
  return {
    idempotencyKey,
    rail: RailName.Sepa,
    debitAccountId: f.accountId,
    amount: toMinorUnits(1_000n),
    currency: Currency.Eur,
    debtor: { name: 'Acme GmbH', account: 'DE-DEBTOR' },
    creditor: { name: 'Bob', account: 'DE-CREDITOR' },
    remittanceText: 'Invoice 1',
  }
}

async function insert(f: PaymentStoreContractFixture, request: CreatePaymentRequest): Promise<PaymentRecord> {
  const inserted = await f.store.transaction((tx) => tx.insertPayment(request))
  if (inserted === undefined) throw new Error(`The store refused a new key: ${request.idempotencyKey}`)

  return inserted
}

function ids(payments: readonly PaymentRecord[]): readonly string[] {
  return payments.map((payment) => payment.id)
}

function inboxEvent(payment: PaymentRecord, id: string): RailEvent {
  return {
    type: RailEventType.RailAccepted,
    id: railEventIdSchema.parse(`${payment.id}:${id}`),
    paymentId: payment.id,
    occurredAt: SETTLED_AT,
  }
}

/**
 * Registers the contract every `PaymentStore` must pass, the mock and the Postgres repository.
 * @param name - name of the implementation under test
 * @param createFixture - builds a fresh, empty store for each test
 */
export function describePaymentStoreContract(
  name: string,
  createFixture: () => Promise<PaymentStoreContractFixture>,
): void {
  describe(`${name} payment store contract`, () => {
    it('stores a payment once per idempotency key and finds it by id and by key', async () => {
      const f = await createFixture()
      const request = requestFor(f, 'contract-k1')
      const inserted = await insert(f, request)
      const again = await f.store.transaction((tx) => tx.insertPayment(request))

      expect(inserted).toMatchObject({ idempotencyKey: 'contract-k1', status: PaymentStatus.Created, amount: 1_000n })
      expect(again).toBeUndefined()
      expect(await f.store.findPayment(inserted.id)).toStrictEqual(inserted)
      expect(await f.store.transaction((tx) => tx.findByIdempotencyKey('contract-k1'))).toStrictEqual(inserted)
      expect(await f.store.findPayment(UNKNOWN_PAYMENT)).toBeUndefined()
    })

    it('rolls back every write of a transaction that throws', async () => {
      const f = await createFixture()
      const failure = new Error('rolled back')

      const work = f.store.transaction(async (tx) => {
        await tx.insertPayment(requestFor(f, 'contract-rollback'))
        throw failure
      })

      await expect(work).rejects.toBe(failure)
      expect(await f.store.transaction((tx) => tx.findByIdempotencyKey('contract-rollback'))).toBeUndefined()
    })

    it('locks a payment, sums the locked balance, and throws PaymentNotFoundError for an unknown payment', async () => {
      const f = await createFixture()
      const payment = await insert(f, requestFor(f, 'contract-lock'))

      const locked = await f.store.transaction(async (tx) => ({
        payment: await tx.lockPayment(payment.id),
        balance: await tx.lockedBalance(f.accountId),
      }))

      expect(locked).toStrictEqual({ payment, balance: f.balance })
      await expect(f.store.transaction((tx) => tx.lockPayment(UNKNOWN_PAYMENT))).rejects.toThrow(PaymentNotFoundError)
    })

    it('changes the status, keeps the settlement time, and records each event id once', async () => {
      const f = await createFixture()
      const payment = await insert(f, requestFor(f, 'contract-status'))
      const event = {
        id: 'contract-event',
        paymentId: payment.id,
        type: PaymentEventType.Settled,
        occurredAt: SETTLED_AT,
      }

      const recorded = await f.store.transaction(async (tx) => {
        await tx.updateStatus({ paymentId: payment.id, status: PaymentStatus.Submitted })
        await tx.updateStatus({ paymentId: payment.id, status: PaymentStatus.Settled, settledAt: SETTLED_AT })
        return [await tx.recordEvent(event), await tx.recordEvent(event)]
      })

      expect(recorded).toStrictEqual([true, false])
      expect(await f.store.findPayment(payment.id)).toStrictEqual({
        ...payment,
        status: PaymentStatus.Settled,
        settledAt: SETTLED_AT.toISOString(),
      })
    })

    it('lists payments stuck in created and failed payments until their case is marked opened', async () => {
      const f = await createFixture()
      const created = await insert(f, requestFor(f, 'contract-created'))
      const failed = await insert(f, requestFor(f, 'contract-failed'))

      await f.store.transaction(async (tx) => {
        await tx.updateStatus({ paymentId: failed.id, status: PaymentStatus.Submitted })
        await tx.updateStatus({ paymentId: failed.id, status: PaymentStatus.Failed })
      })
      const awaiting = await f.store.listAwaitingCase(LIST_LIMIT)
      await f.store.markCaseOpened(failed.id)

      expect({
        createdBefore: ids(await f.store.listCreatedBefore(FAR_AHEAD, LIST_LIMIT)),
        createdLongAgo: ids(await f.store.listCreatedBefore(LONG_AGO, LIST_LIMIT)),
        awaiting: ids(awaiting),
        awaitingAfterMark: ids(await f.store.listAwaitingCase(LIST_LIMIT)),
      }).toStrictEqual({
        createdBefore: [created.id],
        createdLongAgo: [],
        awaiting: [failed.id],
        awaitingAfterMark: [],
      })
      expect((await f.store.findPayment(failed.id))?.caseOpenedAt).toEqual(expect.any(String))
    })

    it('refuses a status change outside the lifecycle and keeps the stored status', async () => {
      const f = await createFixture()
      const payment = await insert(f, requestFor(f, 'contract-skip-submitted'))

      await expect(
        f.store.transaction((tx) =>
          tx.updateStatus({ paymentId: payment.id, status: PaymentStatus.Settled, settledAt: SETTLED_AT }),
        ),
      ).rejects.toThrow(/cannot go/)
      expect((await f.store.findPayment(payment.id))?.status).toBe(PaymentStatus.Created)
    })

    it('counts the payments that may still become a case for the open-case budget', async () => {
      const f = await createFixture()
      const created = await insert(f, requestFor(f, 'contract-open-created'))
      const failed = await insert(f, requestFor(f, 'contract-open-failed'))
      const settled = await insert(f, requestFor(f, 'contract-open-settled'))
      const count = (): Promise<number> => f.store.transaction((tx) => tx.lockAndCountOpenCases())

      await f.store.transaction(async (tx) => {
        // Each through `submitted`, as the lifecycle (and the database, migration 020) requires.
        for (const id of [failed.id, settled.id])
          await tx.updateStatus({ paymentId: id, status: PaymentStatus.Submitted })
        await tx.updateStatus({ paymentId: failed.id, status: PaymentStatus.Failed })
        await tx.updateStatus({ paymentId: settled.id, status: PaymentStatus.Settled, settledAt: SETTLED_AT })
      })
      const beforeCase = await count()
      await f.store.markCaseOpened(failed.id)
      const afterCase = await count()
      const inOpenTransaction = await f.store.transaction(async (tx) => {
        await tx.insertPayment(requestFor(f, 'contract-open-new'))
        return tx.lockAndCountOpenCases()
      })

      expect({ created: created.status, beforeCase, afterCase, inOpenTransaction }).toStrictEqual({
        created: PaymentStatus.Created,
        beforeCase: 2,
        afterCase: 1,
        inOpenTransaction: 2,
      })
    })

    it('keeps inbox events pending, in arrival order, until they are applied or discarded', async () => {
      const f = await createFixture()
      const payment = await insert(f, requestFor(f, 'contract-inbox'))
      const [first, second, third] = [inboxEvent(payment, 'e1'), inboxEvent(payment, 'e2'), inboxEvent(payment, 'e3')]

      for (const event of [first, second, second, third]) await f.store.saveInboundEvent(event)
      const failures = [
        await f.store.recordReplayFailure(first.id, 'down'),
        await f.store.recordReplayFailure(first.id, 'down'),
      ]
      const pending = await f.store.listPendingEvents(FAR_AHEAD, LIST_LIMIT)

      const claims = await f.store.transaction(async (tx) => {
        const claimed = await tx.claimInboundEvent(first.id)
        await tx.markInboundEventApplied(first.id)
        return [claimed, await tx.claimInboundEvent(first.id)]
      })

      await f.store.discardInboundEvent(first.id, 'applied events stay applied')
      await f.store.discardInboundEvent(second.id, 'stuck')

      expect({
        failures,
        pending: pending.events.map((entry) => [entry.event.id, entry.attempts]),
        malformed: pending.malformed,
        tooRecent: (await f.store.listPendingEvents(LONG_AGO, LIST_LIMIT)).events,
        claims,
        left: (await f.store.listPendingEvents(FAR_AHEAD, LIST_LIMIT)).events.map((entry) => entry.event),
      }).toStrictEqual({
        failures: [1, 2],
        pending: [
          [first.id, 2],
          [second.id, 0],
          [third.id, 0],
        ],
        malformed: [],
        tooRecent: [],
        claims: [true, false],
        left: [third],
      })
    })
  })
}
