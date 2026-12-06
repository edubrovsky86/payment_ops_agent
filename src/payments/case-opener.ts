import { PaymentTimeoutError } from './payment.errors'
import { withTimeout } from '../async'

import type { CaseId, PaymentId } from '../../contract/ids/entity-ids.types'
import type { PaymentStore } from './payment-store.types'

/** One hung call to the case opener must not stall the events queued behind it. */
export const CASE_OPEN_TIMEOUT_MS = 5_000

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

/** What `openCaseForPayment` needs. */
export interface CaseOpeningRequest {
  readonly opener: CaseOpener
  readonly store: PaymentStore
  readonly paymentId: PaymentId
  /** Overrides `CASE_OPEN_TIMEOUT_MS`. */
  readonly timeoutMs?: number
}

/**
 * Opens the case of a failed or returned payment, giving up when the opener does not answer in time, and notes
 * on the payment that its case exists, so recovery does not ask again.
 * @param request - the opener, the store and the payment
 * @throws PaymentTimeoutError when the opener does not answer in time
 */
export async function openCaseForPayment(request: CaseOpeningRequest): Promise<void> {
  const timeoutMs = request.timeoutMs ?? CASE_OPEN_TIMEOUT_MS

  await withTimeout(request.opener.openCase(request.paymentId), {
    timeoutMs,
    timeoutError: () => new PaymentTimeoutError('Case opener', timeoutMs),
  })
  await request.store.markCaseOpened(request.paymentId)
}
