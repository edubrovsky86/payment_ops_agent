import { describe, expect, it } from 'vitest'

import { SepaReasonCode } from '../../../contract/rails/sepaReasonCode'
import { PaymentEventType } from '../../../contract/payments/payment'
import { paymentIdSchema, railEventIdSchema } from '../../../contract/ids/entityIds'
import { PaymentTrigger } from '../paymentLifecycle'
import { PostingStep } from '../paymentPostings'
import { opensCase, railEventEffect } from '../railEvents'

import type { RailEvent } from '../../rails/railEvent'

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
