import type { PaymentService } from '../../payments/paymentService'
import type { PaymentStore } from '../../payments/paymentStore'
import type { PaymentId } from '../../../contract/ids/entityIds'

/** Sends a stored payment that is still `created` to its rail. */
export interface CreatedPaymentSender {
  /** Does nothing when the payment is gone. A rail that does not answer leaves the payment `created` for recovery. */
  sendCreated(paymentId: PaymentId): Promise<void>
}

/** `CreatedPaymentSender` over the payment store and the payment service. */
export class StoredPaymentSender implements CreatedPaymentSender {
  constructor(
    private readonly _store: Pick<PaymentStore, 'findPayment'>,
    private readonly _payments: Pick<PaymentService, 'submitCreated'>,
  ) {}

  public async sendCreated(paymentId: PaymentId): Promise<void> {
    const payment = await this._store.findPayment(paymentId)

    if (payment !== undefined) await this._payments.submitCreated(payment)
  }
}
