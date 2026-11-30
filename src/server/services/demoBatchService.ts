import { randomUUID } from 'node:crypto'

import { ConflictError } from '../../errors'
import { CaseStatus } from '../../types/caseStatus'
import { DEMO_PAYMENTS } from './demoBatchPayments'
import { MAX_OPEN_CASES } from './demoBatchLimits'

import type { CaseRepository } from '../../cases/caseRepository'
import type { InFlightDemoPayments } from './demoPaymentRepository'
import type { PaymentService } from '../../payments/paymentService'
import type { LoadDemoBatchRequest, LoadDemoBatchResponse } from '../../types/demoApi'

/** Loads the demo batch for the "Load demo batch" button. */
export interface DemoBatchLoader {
  /**
   * Creates the demo payments through the payment service. The simulated rails fail most of them and the rail
   * events open the cases. Sending the same `batchId` again creates nothing twice.
   * @throws ConflictError when `MAX_OPEN_CASES` cases are `new` or `processing`, counting the demo payments that may still become a case
   */
  loadBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse>
}

/** `DemoBatchLoader` over the payment service and the case queue. */
export class DemoBatchService implements DemoBatchLoader {
  constructor(
    private readonly _payments: Pick<PaymentService, 'createPaymentOutcome'>,
    private readonly _cases: Pick<CaseRepository, 'countByStatus'>,
    private readonly _inFlight: InFlightDemoPayments,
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
    const [counts, inFlight] = await Promise.all([this._cases.countByStatus(), this._inFlight.countInFlight()])
    const open = counts[CaseStatus.New] + counts[CaseStatus.Processing] + inFlight
    if (open >= MAX_OPEN_CASES) {
      throw new ConflictError(
        `${open} cases and demo payments are still waiting for the rails or the case processor (limit ${MAX_OPEN_CASES}). Wait a moment, then load another batch.`,
      )
    }
  }
}
