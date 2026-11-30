import type { CreatedPayment, PaymentService } from '../../payments/paymentService'
import type { CreatePaymentRequest } from '../../payments/paymentRecord'
import type { OpenCaseBudget } from './openCaseBudget'

/** `PaymentService.createPaymentOutcome` behind the open case budget. */
export class BudgetedPaymentCreator implements Pick<PaymentService, 'createPaymentOutcome'> {
  constructor(
    private readonly _payments: Pick<PaymentService, 'createPaymentOutcome'>,
    private readonly _budget: Pick<OpenCaseBudget, 'assertRoomForPayment'>,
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
