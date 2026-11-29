import { describe, expect, it } from 'vitest'

import { RefusalReason } from '../../rails/types'
import { SepaReasonCode } from '../../rails/reason-codes'
import { PaymentStatus } from '../../types/constants'
import { STUCK_CREATED_AFTER_MS } from '../paymentRecovery'
import { buildHarness, sepaRequest } from './harness'

import type { Harness } from './harness'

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
        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 1, casesConfirmed: 0 })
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
        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 0, casesConfirmed: 0 })
      })
    })

    describe('when a failed payment has no case yet', () => {
      it('opens it, and a second run finds the same case', async () => {
        const harness = await buildHarness(() => ({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }))
        harness.handler.start()
        await harness.service.createPayment(sepaRequest('k1'))
        await harness.rail.flush()
        await harness.handler.drain()
        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 0, casesConfirmed: 1 })
        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 0, casesConfirmed: 1 })
      })
    })

    describe('when one payment fails to recover', () => {
      it('still recovers the others', async () => {
        const harness = await buildHarness()
        const submit = harness.rail.submit.bind(harness.rail)
        let calls = 0
        harness.rail.submit = (instruction): ReturnType<typeof submit> => {
          calls += 1
          return calls <= 2 || calls === 3 ? Promise.reject(new Error('rail down')) : submit(instruction)
        }
        await harness.service.createPayment(sepaRequest('k1'))
        await harness.service.createPayment(sepaRequest('k2'))
        harness.clock.advance(STUCK_CREATED_AFTER_MS + 1)
        expect(await harness.recovery.recoverStuckPayments()).toStrictEqual({ resubmitted: 1, casesConfirmed: 0 })
      })
    })
  })
})
