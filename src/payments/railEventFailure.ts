import { NotFoundError } from '../errors'
import { PaymentStatus } from '../types/constants'
import { InvalidPaymentTransitionError } from './paymentErrors'

/**
 * Tells whether an event can never be applied, so it is discarded instead of tried again. An unknown payment is
 * permanent. A lifecycle error is permanent once the payment is past `submitted`: from `created` or `submitted`
 * an earlier event of the same payment may still be waiting (a settlement before the payment is marked
 * `submitted`, a return before its settlement), so the event is kept. Anything else (a database or case store
 * error) is transient.
 * @param err - what applying the event threw
 * @returns true when applying the event again cannot succeed
 */
export function isPermanentEventFailure(err: unknown): boolean {
  if (err instanceof NotFoundError) return true
  if (err instanceof InvalidPaymentTransitionError) {
    return err.from !== PaymentStatus.Created && err.from !== PaymentStatus.Submitted
  }
  return false
}
