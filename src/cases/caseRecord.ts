import type { CaseId, PaymentId } from '../types/entityIds'
import type { CaseRoute } from '../types/caseRoute'
import type { CaseStatus } from '../types/caseStatus'
import type { EvidenceBundle } from '../types/evidenceBundle'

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
