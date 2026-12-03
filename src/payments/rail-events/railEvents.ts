import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment'
import { InvalidPaymentTransitionError, PaymentNotFoundError } from '../paymentErrors'
import { PaymentTrigger } from '../paymentLifecycle'
import { PostingStep } from '../postings/paymentPostings'
import { RailEventType } from '../../rails/railEvent'
import { assertNever } from '../../../contract/errors/appErrors'

import type { ReasonCode } from '../../../contract/rails/reasonCodes'
import type { RailEvent } from '../../rails/railEvent'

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
    case RailEventType.RailAccepted:
      return { eventType: PaymentEventType.Accepted }
    case RailEventType.RailSettled:
      return {
        eventType: PaymentEventType.Settled,
        transition: { trigger: PaymentTrigger.Settle, posting: PostingStep.Settle },
      }
    case RailEventType.RailRejected:
      return {
        eventType: PaymentEventType.Failed,
        reasonCode: event.reasonCode,
        transition: { trigger: PaymentTrigger.Fail, posting: PostingStep.Fail },
      }
    case RailEventType.RailReturned:
      return {
        eventType: PaymentEventType.Returned,
        reasonCode: event.reasonCode,
        transition: { trigger: PaymentTrigger.Return, posting: PostingStep.Return },
      }
    default:
      return assertNever(event)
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

/**
 * Tells whether an event can never be applied, so it is discarded instead of tried again. A missing payment is
 * permanent (another not-found error, such as a missing ledger account, is not). A lifecycle error is permanent once the payment is past `submitted`: from `created` or `submitted`
 * an earlier event of the same payment may still be waiting (a settlement before the payment is marked
 * `submitted`, a return before its settlement), so the event is kept. Anything else (a database or case store
 * error) is transient.
 * @param err - what applying the event threw
 * @returns true when applying the event again cannot succeed
 */
export function isPermanentEventFailure(err: unknown): boolean {
  if (err instanceof PaymentNotFoundError) return true

  if (err instanceof InvalidPaymentTransitionError) {
    return err.from !== PaymentStatus.Created && err.from !== PaymentStatus.Submitted
  }

  return false
}
