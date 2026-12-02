import { ConflictError, ValidationError } from '../../contract/errors/appErrors'
import { CaseStatus } from '../../contract/cases/caseEnums'

import type { CaseStatusChange } from './caseStore'

/**
 * Every allowed status change (src/cases/README.md, Statuses and transitions). `processing` to `processing` is a
 * claim after the lease expired, `needs_review` to `needs_review` is a recorded approval or an edited proposal.
 */
const ALLOWED_TRANSITIONS: Readonly<Record<CaseStatus, readonly CaseStatus[]>> = {
  [CaseStatus.New]: [CaseStatus.Processing],
  [CaseStatus.Processing]: [CaseStatus.Processing, CaseStatus.NeedsReview, CaseStatus.Escalated],
  [CaseStatus.NeedsReview]: [CaseStatus.NeedsReview, CaseStatus.Closed, CaseStatus.AwaitingInfo, CaseStatus.Escalated],
  [CaseStatus.AwaitingInfo]: [CaseStatus.New],
  [CaseStatus.Escalated]: [CaseStatus.NeedsReview],
  [CaseStatus.Closed]: [],
}

/** Tells whether a case in `from` may move to `to`. Pure. */
export function isAllowedTransition(from: CaseStatus, to: CaseStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to)
}

/** A status change that the case state machine does not allow. */
export class InvalidCaseTransitionError extends ConflictError {
  constructor(from: CaseStatus, to: CaseStatus) {
    super(`A ${from} case cannot become ${to}`)
  }
}

/**
 * Checks a status change against the transition table.
 * @throws InvalidCaseTransitionError when the change is not in the table
 */
export function assertTransition(from: CaseStatus, to: CaseStatus): void {
  if (!isAllowedTransition(from, to)) throw new InvalidCaseTransitionError(from, to)
}

/**
 * Checks that a change names the lease holder exactly when the case leaves `processing`.
 * @throws ValidationError when the case leaves `processing` without `lockedBy`, or another status has one
 */
export function assertLease(change: CaseStatusChange): void {
  if (change.from === CaseStatus.Processing && change.lockedBy === undefined) {
    throw new ValidationError('Leaving processing needs the case processor that holds the lease')
  }
  if (change.from !== CaseStatus.Processing && change.lockedBy !== undefined) {
    throw new ValidationError('Only a processing case has a lease')
  }
}

/**
 * `attempts` counts claims since the last human or customer step, so a customer reply (`awaiting_info` to `new`)
 * and a human proposal (`escalated` to `needs_review`) start it again.
 */
export function restartsAttempts(change: CaseStatusChange): boolean {
  return (
    (change.from === CaseStatus.AwaitingInfo && change.to === CaseStatus.New) ||
    (change.from === CaseStatus.Escalated && change.to === CaseStatus.NeedsReview)
  )
}
