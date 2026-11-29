import { ConflictError, ValidationError } from '../errors'

import type { PaymentStatus } from '../types/constants'

/** The customer account cannot cover the payment, so no hold is posted. */
export class InsufficientFundsError extends ValidationError {}

/** A lifecycle step that docs/domain.md does not allow from the payment's current status. */
export class InvalidPaymentTransitionError extends ConflictError {
  constructor(from: PaymentStatus, trigger: string, options?: ErrorOptions) {
    super(`Payment cannot ${trigger} from status ${from}`, options)
  }
}
