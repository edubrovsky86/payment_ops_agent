import { describe, expect, it } from 'vitest'

import { RefusalReason } from '../../rails/types'
import { SepaReasonCode } from '../../rails/reason-codes'
import { PaymentStatus } from '../../types/constants'
import { STUCK_CREATED_AFTER_MS } from '../paymentRecovery'
import { balances, buildHarness, sepaRequest } from './harness'

import type { Harness } from './harness'

async function recoveryBalances(harness: Harness): Promise<{ holds: bigint; settlement: bigint }> {
  const all = await balances(harness.ledger)
  return { holds: all['holds_sepa'] ?? 0n, settlement: all['rail_settlement_sepa'] ?? 0n }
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

describe('PaymentRecovery', () => {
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
  })
})
