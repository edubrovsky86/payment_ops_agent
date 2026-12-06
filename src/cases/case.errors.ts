import { ConflictError } from '../../contract/errors/app.errors'
import type { CaseStatus } from '../../contract/cases/case-enums.consts'

import type { PaymentId } from '../../contract/ids/entity-ids.types'

/** A case was requested for a payment that has not failed and was not returned. */
export class CaseNotOpenableError extends ConflictError {
  constructor(paymentId: PaymentId, status: string) {
    super(`Payment ${paymentId} is ${status}: only a failed or returned payment gets a case`)
  }
}

/** A status change that the case state machine does not allow. */
export class InvalidCaseTransitionError extends ConflictError {
  constructor(from: CaseStatus, to: CaseStatus) {
    super(`A ${from} case cannot become ${to}`)
  }
}
