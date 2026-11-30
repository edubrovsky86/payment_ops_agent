import type { CaseId, PaymentId } from '../../contract/ids/entityIds'

/** Opens a case for a failed payment. Short and idempotent: it never calls the agent. */
export interface CaseOpener {
  /**
   * Opens the case of a failed or returned payment. Opening it again returns the same case.
   * @param paymentId - the failed payment
   * @returns the case, and whether this call created it
   */
  openCase(paymentId: PaymentId): Promise<OpenedCase>
}

/** Answer of `CaseOpener.openCase`. */
export interface OpenedCase {
  readonly caseId: CaseId
  readonly created: boolean
}
