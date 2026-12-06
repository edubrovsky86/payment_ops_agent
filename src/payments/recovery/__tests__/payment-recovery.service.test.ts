import { describe, expect, it } from 'vitest'

import { createLogger } from '../../../logger/logger'
import { RefusalReason } from '../../../rails/rail.types'
import { railEventIdSchema } from '../../../../contract/ids/entity-ids.types'
import { PaymentPoster } from '../../postings/payment-postings'
import { RailEventService } from '../../rail-events/rail-event.service'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import { PaymentStatus } from '../../../../contract/payments/payment.types'
import type { RailEvent } from '../../../rails/rail-event.types'
import {
  RECOVERY_BATCH_SIZE,
  MAX_PENDING_AGE_MS,
  MAX_REPLAY_ATTEMPTS,
  STUCK_CREATED_AFTER_MS,
} from '../payment-recovery.service'
import { balances, buildHarness, sepaRequest } from '../../__tests__/payment-test-harness'

import type { Harness } from '../../__tests__/payment-test-harness'

async function recoveryBalances(harness: Harness): Promise<{ holds: bigint; settlement: bigint }> {
  const all = await balances(harness.ledger)
  return { holds: all['holds_sepa'] ?? 0n, settlement: all['rail_settlement_sepa'] ?? 0n }
}

/** Creates a payment whose rail events reach the handler while it is still `created`, so they stay in the inbox. */
async function leavePendingEvents(harness: Harness, key = 'k1'): Promise<void> {
  const submit = harness.rail.submit.bind(harness.rail)
  let first = true

  const handler = new RailEventService({
    store: harness.store,
    poster: new PaymentPoster(harness.ledger),
    caseOpener: harness.caseOpener,
    rails: [harness.rail],
    logger: createLogger('silent'),
    delay: () => Promise.resolve(),
  })

  handler.start()

  harness.rail.submit = async (instruction): ReturnType<typeof submit> => {
    const result = await submit(instruction)
    if (!first) return result

    first = false
    await harness.rail.flush()
    await handler.drain()

    throw new Error('rail did not answer in time')
  }

  await harness.service.createPayment(sepaRequest(key, 1n))
  harness.rail.submit = submit
}

async function stuckPayment(harness: Harness): Promise<void> {
  const submit = harness.rail.submit.bind(harness.rail)
  let calls = 0

  harness.rail.submit = (instruction): ReturnType<typeof submit> => {
    calls += 1
    return calls === 1 ? Promise.reject(new Error('rail down')) : submit(instruction)
  }

  await harness.service.createPayment(sepaRequest('k1'))
}

describe('PaymentRecoveryService', () => {
  describe('recoverStuckPayments', () => {
    describe('when a payment has been created for too long', () => {
      it('sends it to the rail again', async () => {
        const harness = await buildHarness()

        await stuckPayment(harness)
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 1, casesConfirmed: 0 })
        expect(harness.store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Submitted])
      })

      it('releases the hold when the rail now refuses the payment', async () => {
        const harness = await buildHarness(() => ({ type: 'mockRefuse', reason: RefusalReason.CutoffMissed }))
        const submit = harness.rail.submit.bind(harness.rail)
        let calls = 0

        harness.rail.submit = (instruction): ReturnType<typeof submit> => {
          calls += 1
          return calls === 1 ? Promise.reject(new Error('rail down')) : submit(instruction)
        }

        await harness.service.createPayment(sepaRequest('k1'))
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        await harness.recovery.recoverStuckPayments()
        expect(harness.store.payments().map((payment) => payment.status)).toStrictEqual([PaymentStatus.Rejected])
      })
    })

    describe('when a payment was created a moment ago', () => {
      it('leaves it alone', async () => {
        const harness = await buildHarness()

        await stuckPayment(harness)
        expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 0, casesConfirmed: 0 })
      })
    })

    describe('when a failed payment has no case yet', () => {
      it('opens it once, and a second run does not ask again', async () => {
        const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }))
        const open = harness.caseOpener.openCase.bind(harness.caseOpener)
        let failing = true
        let calls = 0

        harness.caseOpener.openCase = (paymentId): ReturnType<typeof open> => {
          calls += 1
          return failing ? Promise.reject(new Error('case store down')) : open(paymentId)
        }

        harness.handler.start()
        await harness.service.createPayment(sepaRequest('k1'))
        await harness.rail.flush()
        await harness.handler.drain()
        failing = false
        const callsBefore = calls

        expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ casesConfirmed: 1 })
        expect(calls).toBe(callsBefore + 1)
        expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ casesConfirmed: 0 })
        expect(calls).toBe(callsBefore + 1)
      })
    })

    describe('when a rail event was given up on because the rail was slow', () => {
      it('replays it from the inbox and moves the money exactly once', async () => {
        const harness = await buildHarness()

        harness.handler.start()
        const submit = harness.rail.submit.bind(harness.rail)
        let first = true

        harness.rail.submit = async (instruction): ReturnType<typeof submit> => {
          const result = await submit(instruction)
          if (!first) return result

          first = false
          await harness.rail.flush()
          await harness.handler.drain()

          throw new Error('rail did not answer in time')
        }

        const payment = await harness.service.createPayment(sepaRequest('k1'))

        expect(payment.status).toBe(PaymentStatus.Created)
        expect(harness.store.inboxStates()['payment-1:settled']).toBe('pending')
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)

        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({
          skipped: false,
          resubmitted: 1,
          eventsReplayed: 1,
          casesConfirmed: 0,
        })

        expect(harness.store.payments().map((stored) => stored.status)).toStrictEqual([PaymentStatus.Settled])
        expect(await recoveryBalances(harness)).toStrictEqual({ holds: 0n, settlement: 10_000n })
        await harness.recovery.recoverStuckPayments()
        expect(await recoveryBalances(harness)).toStrictEqual({ holds: 0n, settlement: 10_000n })
      })
    })

    describe('when a run is still in progress', () => {
      it('returns at once from the second call', async () => {
        const harness = await buildHarness()

        await stuckPayment(harness)
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)

        const [first, second] = await Promise.all([
          harness.recovery.recoverStuckPayments(),
          harness.recovery.recoverStuckPayments(),
        ])

        expect([first.skipped, second.skipped]).toStrictEqual([false, true])
      })
    })

    describe('when one payment fails to recover', () => {
      it('still recovers the others', async () => {
        const harness = await buildHarness()
        const submit = harness.rail.submit.bind(harness.rail)
        let calls = 0

        harness.rail.submit = (instruction): ReturnType<typeof submit> => {
          calls += 1
          return calls <= 3 ? Promise.reject(new Error('rail down')) : submit(instruction)
        }

        await harness.service.createPayment(sepaRequest('k1'))
        await harness.service.createPayment(sepaRequest('k2'))
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        expect(await harness.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 1, casesConfirmed: 0 })
      })
    })

    describe('when a return was stored before its settlement could be applied', () => {
      it('replays them in arrival order', async () => {
        const harness = await buildHarness(() => ({
          type: 'mockSettleThenReturn',
          reasonCode: SepaReasonCode.ClosedAccount,
        }))

        await leavePendingEvents(harness)
        expect(harness.store.inboxStates()['payment-1:returned']).toBe('pending')
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        await harness.recovery.recoverStuckPayments()
        expect(harness.store.payments().map((stored) => stored.status)).toStrictEqual([PaymentStatus.Returned])
        expect((await balances(harness.ledger))['suspense_sepa']).toBe(1n)
      })
    })

    describe('when more payments are stuck than one run takes', () => {
      it('does not let them starve a newer event', async () => {
        const harness = await buildHarness(undefined, { maxOpenCases: RECOVERY_BATCH_SIZE * 2 })

        for (let index = 0; index < RECOVERY_BATCH_SIZE + 1; index += 1)
          await leavePendingEvents(harness, `old-${index}`)

        harness.rail.submit = (): ReturnType<typeof harness.rail.submit> => Promise.reject(new Error('rail down'))
        const fresh = await harness.service.createPayment(sepaRequest('fresh', 1n))

        expect(fresh.status).toBe(PaymentStatus.Created)

        const settled: RailEvent = {
          type: 'railSettled',
          id: railEventIdSchema.parse('fresh:settled'),
          paymentId: fresh.id,
          occurredAt: new Date(0),
        }

        await harness.store.transaction((tx) =>
          tx.updateStatus({ paymentId: fresh.id, status: PaymentStatus.Submitted }),
        )

        await harness.store.saveInboundEvent(settled)
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        await harness.recovery.recoverStuckPayments()
        await harness.recovery.recoverStuckPayments()
        expect(harness.store.payments().find((stored) => stored.id === fresh.id)?.status).toBe(PaymentStatus.Settled)
      })
    })

    describe('when an event stays pending', () => {
      it('is discarded as stuck after the attempts', async () => {
        const harness = await buildHarness()

        await leavePendingEvents(harness)
        harness.rail.submit = (): ReturnType<typeof harness.rail.submit> => Promise.reject(new Error('rail down'))
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)

        for (let run = 0; run < MAX_REPLAY_ATTEMPTS - 1; run += 1) await harness.recovery.recoverStuckPayments()

        expect(harness.store.inboxStates()['payment-1:settled']).toBe('pending')
        await harness.recovery.recoverStuckPayments()
        expect(harness.store.inboxStates()['payment-1:settled']).toBe('discarded')
      })

      it('is discarded as stuck once it is older than the maximum age', async () => {
        const harness = await buildHarness()

        await leavePendingEvents(harness)
        harness.rail.submit = (): ReturnType<typeof harness.rail.submit> => Promise.reject(new Error('rail down'))
        harness.clock.advance(MAX_PENDING_AGE_MS + 1)
        await harness.recovery.recoverStuckPayments()
        expect(harness.store.inboxStates()['payment-1:settled']).toBe('discarded')
      })
    })

    describe('when one step fails', () => {
      it('still runs the steps after it', async () => {
        const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }))
        const open = harness.caseOpener.openCase.bind(harness.caseOpener)
        let failing = true

        harness.caseOpener.openCase = (paymentId): ReturnType<typeof open> =>
          failing ? Promise.reject(new Error('case store down')) : open(paymentId)

        harness.handler.start()
        await harness.service.createPayment(sepaRequest('k1'))
        await harness.rail.flush()
        await harness.handler.drain()
        failing = false

        harness.store.listCreatedBefore = (): ReturnType<typeof harness.store.listCreatedBefore> =>
          Promise.reject(new Error('database hiccup'))

        harness.store.listPendingEvents = (): ReturnType<typeof harness.store.listPendingEvents> =>
          Promise.reject(new Error('database hiccup'))

        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({
          skipped: false,
          resubmitted: 0,
          eventsReplayed: 0,
          casesConfirmed: 1,
        })
      })
    })
  })
})
