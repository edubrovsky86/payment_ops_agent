import { ResendPaymentRepository } from '../../../src/payments/store/resendPayment.repository'

import type { Transaction } from 'kysely'
import type { DB } from '../../../src/db/schema'
import type { CreatePaymentRequest } from '../../../src/payments/paymentRecord.types'
import type { PaymentId } from '../../../contract/ids/entityIds.types'

/** The real resend repository that records each request and can be told to fail after storing the payment. */
export class MockResendPaymentRepository extends ResendPaymentRepository {
  public readonly requests: CreatePaymentRequest[] = []
  public failWith: Error | undefined

  public override async createResend(request: CreatePaymentRequest, trx: Transaction<DB>): Promise<PaymentId> {
    this.requests.push(request)

    const paymentId = await super.createResend(request, trx)

    if (this.failWith) throw this.failWith

    return paymentId
  }
}
