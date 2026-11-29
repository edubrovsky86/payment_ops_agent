import { withTimeout } from './withTimeout'

import type { CaseOpener, OpenedCase } from '../cases/types'
import type { PaymentId } from '../types/ids'

/** One hung call to the case opener must not stall the events queued behind it. */
export const CASE_OPEN_TIMEOUT_MS = 5_000

/**
 * Opens the case of a failed or returned payment, giving up when the opener does not answer in time.
 * @param opener - the case opener
 * @param paymentId - the failed or returned payment
 * @param timeoutMs - how long to wait, `CASE_OPEN_TIMEOUT_MS` by default
 * @returns the case
 * @throws PaymentTimeoutError when the opener does not answer in time
 */
export function openCaseWithTimeout(
  opener: CaseOpener,
  paymentId: PaymentId,
  timeoutMs: number = CASE_OPEN_TIMEOUT_MS,
): Promise<OpenedCase> {
  return withTimeout(opener.openCase(paymentId), { timeoutMs, name: 'Case opener' })
}
