import { describe, expect, it } from 'vitest'

import { NotFoundError } from '../../../../contract/errors/app.errors'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import { PaymentEventType, PaymentStatus } from '../../../../contract/payments/payment.types'
import { paymentIdSchema, railEventIdSchema } from '../../../../contract/ids/entity-ids.types'
import { InvalidPaymentTransitionError, PaymentNotFoundError } from '../../payment.errors'
import { PaymentTrigger } from '../../payment-lifecycle'
import { PostingStep } from '../../postings/payment-postings'
import { parseRailEvent, serializeRailEvent } from '../../store/rail-event-payload'
import { isPermanentEventFailure, opensCase, railEventEffect } from '../rail-events'

import type { RailEvent } from '../../../rails/rail-event.types'

const base = { id: railEventIdSchema.parse('e1'), paymentId: paymentIdSchema.parse('p1'), occurredAt: new Date(0) }

describe('railEventEffect', () => {
  it('only records an acceptance', () => {
    expect(railEventEffect({ type: 'railAccepted', ...base })).toStrictEqual({ eventType: PaymentEventType.Accepted })
  })

  it('settles on a settlement', () => {
    expect(railEventEffect({ type: 'railSettled', ...base })).toStrictEqual({
      eventType: PaymentEventType.Settled,
      transition: { trigger: PaymentTrigger.Settle, posting: PostingStep.Settle },
    })
  })

  it('fails a payment the rail rejected, keeping the reason code', () => {
    const event: RailEvent = { type: 'railRejected', reasonCode: SepaReasonCode.ClosedAccount, ...base }
    expect(railEventEffect(event)).toStrictEqual({
      eventType: PaymentEventType.Failed,
      reasonCode: SepaReasonCode.ClosedAccount,
      transition: { trigger: PaymentTrigger.Fail, posting: PostingStep.Fail },
    })
  })

  it('returns a payment the beneficiary bank returned, keeping the reason code', () => {
    const event: RailEvent = { type: 'railReturned', reasonCode: SepaReasonCode.ClosedAccount, ...base }
    expect(railEventEffect(event)).toStrictEqual({
      eventType: PaymentEventType.Returned,
      reasonCode: SepaReasonCode.ClosedAccount,
      transition: { trigger: PaymentTrigger.Return, posting: PostingStep.Return },
    })
  })
})

describe('opensCase', () => {
  it('is true for a failure and a return only', () => {
    const reasonCode = SepaReasonCode.ClosedAccount

    const events: RailEvent[] = [
      { type: 'railAccepted', ...base },
      { type: 'railSettled', ...base },
      { type: 'railRejected', reasonCode, ...base },
      { type: 'railReturned', reasonCode, ...base },
    ]

    expect(events.map((event) => opensCase(railEventEffect(event)))).toStrictEqual([false, false, true, true])
  })
})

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
