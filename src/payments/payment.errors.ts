import { ConflictError, NotFoundError, ValidationError } from '../../contract/errors/app.errors'

import type { PaymentStatus } from '../../contract/payments/payment.types'

/** The customer account cannot cover the payment, so no hold is posted. */
export class InsufficientFundsError extends ValidationError {}

/** A lifecycle step that src/payments/README.md does not allow from the payment's current status. */
export class InvalidPaymentTransitionError extends ConflictError {
  constructor(
    public readonly from: PaymentStatus,
    trigger: string,
    options?: ErrorOptions,
  ) {
    super(`Payment cannot ${trigger} from status ${from}`, options)
  }
}

/** An outside call (the rail, the case opener) did not answer in time. */
export class PaymentTimeoutError extends Error {
  constructor(name: string, timeoutMs: number) {
    super(`${name} did not answer within ${timeoutMs} ms`)
    this.name = 'PaymentTimeoutError'
  }
}

/** No payment has this id. The only not-found case that makes a rail event permanent. */
export class PaymentNotFoundError extends NotFoundError {}
