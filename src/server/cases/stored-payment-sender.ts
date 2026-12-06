import type { PaymentId } from '../../../contract/ids/entity-ids.types'
import type { PaymentService } from '../../payments'
import type { PaymentStore } from '../../payments'

/** Sends a stored payment that is still `created` to its rail: the corrected payment of an approved resend. */
export class StoredPaymentSender {
  constructor(
    private readonly _store: PaymentStore,
    private readonly _payments: PaymentService,
  ) {}

  /** Does nothing when the payment is gone. A rail that does not answer leaves the payment `created` for recovery. */
  public async sendCreated(paymentId: PaymentId): Promise<void> {
    const payment = await this._store.findPayment(paymentId)

    if (payment !== undefined) await this._payments.submitCreated(payment)
  }
}
