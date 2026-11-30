import { randomUUID } from 'node:crypto'

import { DEMO_PAYMENTS } from './demoBatchPayments'

import type { OpenCaseBudget } from './openCaseBudget'
import type { PaymentService } from '../../payments/paymentService'
import type { LoadDemoBatchRequest, LoadDemoBatchResponse } from '../../../contract/api/demoApi'

/** Loads the demo batch for the "Load demo batch" button. */
export interface DemoBatchLoader {
  /**
   * Creates the demo payments through the payment service. The simulated rails fail most of them and the rail
   * events open the cases. Sending the same `batchId` again creates nothing twice.
   * @throws ConflictError when the open case budget is used up (`MAX_OPEN_CASES`)
   */
  loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse>
}

/** `DemoBatchLoader` over the payment service and the open case budget. */
export class DemoBatchService implements DemoBatchLoader {
  constructor(
    private readonly _payments: Pick<PaymentService, 'createPaymentOutcome'>,
    private readonly _budget: Pick<OpenCaseBudget, 'assertRoom'>,
  ) {}

  public async loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse> {
    await this._budget.assertRoom()
    const batchId = request.batchId ?? randomUUID()
    let paymentsCreated = 0

    for (const demo of DEMO_PAYMENTS) {
      const { created } = await this._payments.createPaymentOutcome({
        ...demo.request,
        idempotencyKey: `demo:${batchId}:${demo.id}`,
      })

      if (created) paymentsCreated += 1
    }

    return { batchId, paymentsCreated }
  }
}
