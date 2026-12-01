import type { CreatedPayment, PaymentCreator } from '../../payments/paymentCreator'
import type { CreatePaymentRequest } from '../../payments/paymentRecord'
import type { CaseBudget } from './caseBudget'

/** `PaymentService.createPaymentOutcome` behind the open case budget. */
export class BudgetedPaymentCreator implements PaymentCreator {
  constructor(
    private readonly _payments: PaymentCreator,
    private readonly _budget: CaseBudget,
  ) {}

  /**
   * Creates the payment unless the budget is used up. A replay of an existing payment is never refused.
   * @throws ConflictError when the key is new and too many cases are open
   */
  public async createPaymentOutcome(request: CreatePaymentRequest): Promise<CreatedPayment> {
    await this._budget.assertRoomForPayment(request.idempotencyKey)
    return this._payments.createPaymentOutcome(request)
  }
}
