import type { CaseRoute, CaseStatus } from '../../contract/cases/case-enums.consts'
import type { CaseId, PaymentId } from '../../contract/ids/entity-ids.types'
import type { EvidenceBundle } from '../../contract/cases/evidence-bundle.types'
import type { RailName } from '../../contract/rails/rail-types'
import type { CaseListSort } from '../../contract/api/case-list-api.types'
import type { CaseDraft } from './case-draft'
import type { ClaimedCase } from './case-router.types'

/** Longer than the agent timeout plus margin, so a healthy case processor never loses its lease (src/case-processor/README.md). */
export const CASE_LEASE_MS = 180_000

/** Two crashes on the same case means something is wrong with the case, not the process (src/case-processor/README.md). */
export const MAX_ATTEMPTS = 3

/** The case queue. `CaseRepository` implements it on Postgres. */
export interface CaseStore {
  /**
   * Inserts the case of a payment. Another case for the same payment wins when it exists.
   * @returns the new case id, or `undefined` when the payment already has a case
   */
  insert(paymentId: PaymentId, draft: CaseDraft): Promise<CaseId | undefined>

  /** The case with this id, if there is one. */
  findCase(caseId: CaseId): Promise<CaseRecord | undefined>

  /** The case of a payment, if it has one. */
  findByPaymentId(paymentId: PaymentId): Promise<CaseRecord | undefined>

  /** One page of the cases that match the filter, in the window's order. */
  listCases(filter: CaseListFilter, window: CaseListWindow): Promise<readonly CaseRecord[]>

  /** How many cases match the filter. */
  countCases(filter: CaseListFilter): Promise<number>

  /** How many cases are in each status, zero included, among the cases the other filters allow. */
  countByStatus(filter?: Omit<CaseListFilter, 'status'>): Promise<Record<CaseStatus, number>>

  /** How many cases are on the route. */
  countByRoute(route: CaseRoute): Promise<number>

  /** Claims the oldest claimable case, or `undefined` when nothing can be claimed. */
  claimNext(claim: CaseClaim): Promise<ClaimedCase | undefined>

  /** Ends the lease of a claimed case now. Returns whether the case was still held by `lease.lockedBy`. */
  releaseCase(lease: CaseLease): Promise<boolean>

  /** Changes the status when the case is still in `change.from`. Returns whether the change applied. */
  transition(change: CaseStatusChange): Promise<boolean>
}

/** Which cases a list returns. Every given field must match. */
export interface CaseListFilter {
  readonly status?: CaseStatus
  readonly rail?: RailName
  readonly route?: CaseRoute
  /** Leaves out the cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
}

/** Which page of a list, in which order. */
export interface CaseListWindow {
  readonly sort: CaseListSort
  readonly limit: number
  readonly offset: number
}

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
