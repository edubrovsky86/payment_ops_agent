import type { CreatePaymentRequest, PaymentRecord } from './paymentRecord'

/** A payment and whether the call stored it (false: the idempotency key had created it before). */
export interface CreatedPayment {
  readonly payment: PaymentRecord
  readonly created: boolean
}

/** Creates payments. `PaymentService` implements it. */
export interface PaymentCreator {
  /**
   * Creates a payment, or returns the one the same `idempotencyKey` created before.
   * @param request - the payment instruction
   * @returns the payment as it stands, and `created` (false on an idempotent replay)
   */
  createPaymentOutcome(request: CreatePaymentRequest): Promise<CreatedPayment>
}
