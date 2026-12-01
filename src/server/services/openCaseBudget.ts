import { ConflictError } from '../../errors'
import { CaseStatus } from '../../../contract/cases/caseEnums'

import type { CaseStore } from '../../cases/caseStore'
import type { CreatedPayment, PaymentCreator } from '../../payments/paymentService'
import type { CreatePaymentRequest } from '../../payments/paymentRecord'

/**
 * Payment creation is refused while this many cases are `new` or `processing`, counting the payments that may still
 * become a case (docs/domain.md). It applies to every way of creating a payment, the demo batch and
 * `POST /api/payments`. A demo batch is 30 payments and about 25 cases (19 `new` for the case processor, 6 compliance
 * cases that start `escalated`), so the cap keeps the LLM spend bounded without rate limiting.
 */
export const MAX_OPEN_CASES = 50

/**
 * What the open case budget needs to know about payments. `InFlightPaymentRepository` implements it; the budget's
 * unit tests pass a mock.
 */
export interface InFlightPayments {
  /** Payments that are not final and have no case yet. */
  countInFlight(): Promise<number>
  /** Whether a payment was already created under this idempotency key. */
  hasIdempotencyKey(idempotencyKey: string): Promise<boolean>
}

/** Refuses new payments while too many cases wait for the case processor. */
export class OpenCaseBudget {
  constructor(
    private readonly _cases: CaseStore,
    private readonly _payments: InFlightPayments,
  ) {}

  /**
   * Counts the `new` and `processing` cases plus the payments that may still become a case. Compliance cases that
   * start `escalated` are not counted.
   * @throws ConflictError when `MAX_OPEN_CASES` or more are open
   */
  public async assertRoom(): Promise<void> {
    const [counts, inFlight] = await Promise.all([this._cases.countByStatus(), this._payments.countInFlight()])
    const open = counts[CaseStatus.New] + counts[CaseStatus.Processing] + inFlight

    if (open >= MAX_OPEN_CASES) {
      throw new ConflictError(
        `${open} cases and payments are still waiting for the rails or the case processor (limit ${MAX_OPEN_CASES}). Wait a moment, then try again.`,
      )
    }
  }

  /**
   * Like `assertRoom`, but a replay of a payment that already exists creates nothing, so it always passes.
   * @param idempotencyKey - the key of the payment about to be created
   * @throws ConflictError when the key is new and `MAX_OPEN_CASES` or more are open
   */
  public async assertRoomForPayment(idempotencyKey: string): Promise<void> {
    if (await this._payments.hasIdempotencyKey(idempotencyKey)) return
    await this.assertRoom()
  }
}

/** `PaymentService.createPaymentOutcome` behind the open case budget. */
export class BudgetedPaymentCreator implements PaymentCreator {
  constructor(
    private readonly _payments: PaymentCreator,
    private readonly _budget: OpenCaseBudget,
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
