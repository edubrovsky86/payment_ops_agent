import { randomUUID } from 'node:crypto'

import { DEMO_PAYMENTS } from './demoBatchPayments'

import type { PaymentService } from '../../payments/creation/paymentService'
import type { LoadDemoBatchRequest, LoadDemoBatchResponse } from '../../../contract/api/demoApi'

/** Loads the demo batch for the "Load demo batch" button, over the payment service. */
export class DemoBatchService {
  constructor(private readonly _payments: PaymentService) {}

  /**
   * Creates the demo payments through the payment service. The simulated rails fail most of them and the rail
   * events open the cases. Sending the same `batchId` again creates nothing twice. The batch needs room in the
   * open-case budget for all its new payments up front; each payment is checked again when it is stored, so a
   * concurrent creation can still stop the batch partway at the cap.
   * @throws ConflictError when the open-case budget (`MAX_OPEN_CASES`) has no room for the whole batch
   */
  public async loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse> {
    const batchId = request.batchId ?? randomUUID()
    const keyOf = (demo: (typeof DEMO_PAYMENTS)[number]): string => `demo:${batchId}:${demo.id}`

    await this._payments.assertRoomFor(DEMO_PAYMENTS.map(keyOf))
    let paymentsCreated = 0

    for (const demo of DEMO_PAYMENTS) {
      const { created } = await this._payments.createPaymentOutcome({
        ...demo.request,
        idempotencyKey: keyOf(demo),
      })

      if (created) paymentsCreated += 1
    }

    return { batchId, paymentsCreated }
  }
}
