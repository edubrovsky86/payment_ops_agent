import { randomUUID } from 'node:crypto'

import { ConflictError } from '../../errors'
import { CaseStatus } from '../../types/caseStatus'
import { DEMO_PAYMENTS } from './demoBatchPayments'
import { MAX_OPEN_CASES } from './demoBatchLimits'

import type { CaseRepository } from '../../cases/caseRepository'
import type { PaymentService } from '../../payments/paymentService'
import type { LoadDemoBatchRequest, LoadDemoBatchResponse } from '../../types/demoApi'

/** Loads the demo batch for the "Load demo batch" button. */
export interface DemoBatchLoader {
  /**
   * Creates the demo payments through the payment service. The simulated rails fail most of them and the rail
   * events open the cases. Sending the same `batchId` again creates nothing twice.
   * @throws ConflictError when `MAX_OPEN_CASES` cases are still `new` or `processing`
   */
  loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse>
}

/** `DemoBatchLoader` over the payment service and the case queue. */
export class DemoBatchService implements DemoBatchLoader {
  constructor(
    private readonly _payments: Pick<PaymentService, 'createPaymentOutcome'>,
    private readonly _cases: Pick<CaseRepository, 'countByStatus'>,
  ) {}

  public async loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse> {
    await this._assertRoomForCases()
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

  private async _assertRoomForCases(): Promise<void> {
    const counts = await this._cases.countByStatus()
    const open = counts[CaseStatus.New] + counts[CaseStatus.Processing]
    if (open >= MAX_OPEN_CASES) {
      throw new ConflictError(
        `${open} cases are still new or processing (limit ${MAX_OPEN_CASES}). Wait for the case processor to catch up, then load another batch.`,
      )
    }
  }
}
