import type { CaseStatus } from '../../contract/cases/caseStatus'
import type { CaseId } from '../../contract/ids/entityIds'

/** Who claims a case and for how long. */
export interface CaseClaim {
  readonly workerId: string
  readonly leaseMs: number
}

/** The case a case processor holds the lease of. */
export interface CaseLease {
  readonly caseId: CaseId
  readonly lockedBy: string
}

/** A conditional status change: it applies only while the case is still in `from` (and held by `lockedBy`). */
export interface CaseStatusChange {
  readonly caseId: CaseId
  readonly from: CaseStatus
  /** Never `processing`: a claim goes through `claimNext`. */
  readonly to: Exclude<CaseStatus, typeof CaseStatus.Processing>
  /** Required to leave `processing`: the case processor that holds the lease. */
  readonly lockedBy?: string
}
