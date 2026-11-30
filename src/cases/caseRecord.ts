import type { CaseId, PaymentId } from '../../contract/ids/entityIds'
import type { CaseRoute } from '../../contract/cases/caseRoute'
import type { CaseStatus } from '../../contract/cases/caseStatus'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'

/** A row of the case queue. */
export interface CaseRecord {
  readonly id: CaseId
  readonly paymentId: PaymentId
  readonly status: CaseStatus
  readonly route: CaseRoute
  readonly evidence: EvidenceBundle
  /** Claims since the last human or customer step, counting each reclaim after an expired lease. */
  readonly attempts: number
  /** The case processor that holds the lease. Absent unless the case is `processing`. */
  readonly lockedBy?: string
  readonly leaseExpiresAt?: Date
  readonly createdAt: Date
  readonly updatedAt: Date
}
