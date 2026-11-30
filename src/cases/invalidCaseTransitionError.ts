import { ConflictError } from '../errors'

import type { CaseStatus } from '../../contract/cases/caseStatus'

/** A status change that the case state machine does not allow. */
export class InvalidCaseTransitionError extends ConflictError {
  constructor(from: CaseStatus, to: CaseStatus) {
    super(`A ${from} case cannot become ${to}`)
  }
}
