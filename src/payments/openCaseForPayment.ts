import { withTimeout } from './withTimeout'

import type { CaseOpener } from './caseOpener'
import type { PaymentId } from '../../contract/ids/entityIds'
import type { PaymentStore } from './paymentStore'

/** One hung call to the case opener must not stall the events queued behind it. */
export const CASE_OPEN_TIMEOUT_MS = 5_000

/** What `openCaseForPayment` needs. */
export interface CaseOpeningRequest {
  readonly opener: CaseOpener
  readonly store: Pick<PaymentStore, 'markCaseOpened'>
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
  await withTimeout(request.opener.openCase(request.paymentId), {
    timeoutMs: request.timeoutMs ?? CASE_OPEN_TIMEOUT_MS,
    name: 'Case opener',
  })
  await request.store.markCaseOpened(request.paymentId)
}
