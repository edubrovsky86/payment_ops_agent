import { describe, expect, it } from 'vitest'

import { NotFoundError } from '../../errors'
import { SepaReasonCode } from '../../../contract/rails/sepaReasonCode'
import { PaymentStatus } from '../../../contract/payments/paymentStatus'
import { paymentIdSchema, railEventIdSchema } from '../../../contract/ids/entityIds'
import { InvalidPaymentTransitionError, PaymentNotFoundError } from '../paymentErrors'
import { parseRailEvent, serializeRailEvent } from '../railEventPayload'
import { isPermanentEventFailure } from '../railEventFailure'
import { runWithConcurrency } from '../runWithConcurrency'

import type { RailEvent } from '../../rails/railEvent'

describe('isPermanentEventFailure', () => {
  it.each([
    ['a missing payment', new PaymentNotFoundError('no payment'), true],
    ['another missing thing, such as a ledger account', new NotFoundError('no account'), false],
    [
      'a step from created, which an earlier event may still unlock',
      new InvalidPaymentTransitionError(PaymentStatus.Created, 'settle'),
      false,
    ],
    ['a step from submitted', new InvalidPaymentTransitionError(PaymentStatus.Submitted, 'return'), false],
    ['a step from failed', new InvalidPaymentTransitionError(PaymentStatus.Failed, 'settle'), true],
    ['a step from settled', new InvalidPaymentTransitionError(PaymentStatus.Settled, 'fail'), true],
    ['a database error', new Error('connection reset'), false],
  ])('treats %s accordingly', (_label, err, permanent) => {
    expect(isPermanentEventFailure(err)).toBe(permanent)
  })
})

describe('rail event payload', () => {
  it('round-trips every event type', () => {
    const base = { id: railEventIdSchema.parse('e1'), paymentId: paymentIdSchema.parse('p1'), occurredAt: new Date(5) }

    const events: RailEvent[] = [
      { type: 'railAccepted', ...base },
      { type: 'railSettled', ...base },
      { type: 'railRejected', reasonCode: SepaReasonCode.ClosedAccount, ...base },
      { type: 'railReturned', reasonCode: SepaReasonCode.ClosedAccount, ...base },
    ]

    expect(events.map((event) => parseRailEvent(JSON.parse(JSON.stringify(serializeRailEvent(event)))))).toStrictEqual(
      events,
    )
  })

  it('rejects a payload that is not a rail event', () => {
    expect(() => parseRailEvent({ type: 'railRejected', id: 'e1' })).toThrow()
  })
})

describe('runWithConcurrency', () => {
  it('never runs more than the limit at once and works on every item', async () => {
    let running = 0
    let peak = 0
    const done: number[] = []

    await runWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((resolve) => setImmediate(resolve))
      running -= 1
      done.push(item)
    })

    expect([peak, done.sort()]).toStrictEqual([3, [1, 2, 3, 4, 5, 6, 7]])
  })
})
