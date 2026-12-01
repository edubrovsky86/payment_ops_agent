import type { CaseRoute } from '../../contract/cases/caseRoute'
import type { CaseStatus } from '../../contract/cases/caseStatus'
import type { CaseId, PaymentId } from '../../contract/ids/entityIds'
import type { RailName } from '../../contract/rails/railName'
import type { CaseDraft } from './caseDraft'
import type { CaseRecord } from './caseRecord'
import type { ClaimedCase } from './caseRouter'
import type { CaseClaim, CaseLease, CaseStatusChange } from './caseStatusChange'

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

  /** The newest cases that match the filter. */
  listCases(filter: CaseListFilter): Promise<readonly CaseRecord[]>

  /** How many cases are in each status, zero included. */
  countByStatus(filter?: Pick<CaseListFilter, 'excludeRoute'>): Promise<Record<CaseStatus, number>>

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
