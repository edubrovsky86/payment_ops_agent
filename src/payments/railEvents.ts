import { PaymentEventType } from '../../contract/payments/payment'
import { PaymentTrigger } from './paymentLifecycle'
import { PostingStep } from './paymentPostings'
import { RailAccepted, RailRejected, RailReturned, RailSettled } from '../rails/railEvent'

import type { ReasonCode } from '../../contract/rails/reasonCodes'
import type { RailEvent } from '../rails/railEvent'

/** What a rail event does to a payment. */
export interface RailEventEffect {
  readonly eventType: PaymentEventType
  readonly reasonCode?: ReasonCode
  /** Absent when the event only gets recorded (`railAccepted`). */
  readonly transition?: { readonly trigger: PaymentTrigger; readonly posting: PostingStep }
}

/**
 * Says how a rail message changes a payment: the event to record, and the lifecycle step and posting it causes.
 * A rejection after acceptance is a failed payment (`rejected` is a payment stopped before the rail).
 * @param event - the rail message
 * @returns the effect
 */
export function railEventEffect(event: RailEvent): RailEventEffect {
  switch (event.type) {
    case RailAccepted:
      return { eventType: PaymentEventType.Accepted }
    case RailSettled:
      return {
        eventType: PaymentEventType.Settled,
        transition: { trigger: PaymentTrigger.Settle, posting: PostingStep.Settle },
      }
    case RailRejected:
      return {
        eventType: PaymentEventType.Failed,
        reasonCode: event.reasonCode,
        transition: { trigger: PaymentTrigger.Fail, posting: PostingStep.Fail },
      }
    case RailReturned:
      return {
        eventType: PaymentEventType.Returned,
        reasonCode: event.reasonCode,
        transition: { trigger: PaymentTrigger.Return, posting: PostingStep.Return },
      }
    default:
      return event satisfies never
  }
}

/**
 * Tells whether a rail message leaves the payment with money in suspense, so a case must exist.
 * @param effect - the effect of the message
 * @returns true for a failure or a return
 */
export function opensCase(effect: RailEventEffect): boolean {
  return effect.transition?.trigger === PaymentTrigger.Fail || effect.transition?.trigger === PaymentTrigger.Return
}
