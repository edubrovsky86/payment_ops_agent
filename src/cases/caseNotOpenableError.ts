import { ConflictError } from '../errors'

import type { PaymentId } from '../../contract/ids/entityIds'

/** A case was requested for a payment that has not failed and was not returned. */
export class CaseNotOpenableError extends ConflictError {
  constructor(paymentId: PaymentId, status: string) {
    super(`Payment ${paymentId} is ${status}: only a failed or returned payment gets a case`)
  }
}
