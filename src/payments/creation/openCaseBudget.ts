import { ConflictError } from '../../../contract/errors/app.errors'

/**
 * Payment creation is refused once this many cases are `new` or `processing`, counting the payments that may still
 * become a case (src/payments/README.md). It applies to every way of creating a payment, the demo batch and
 * `POST /api/payments`. A demo batch is 30 payments and about 25 cases (19 `new` for the case processor, 6 compliance
 * cases that start `escalated`), so the cap keeps the LLM spend bounded without rate limiting.
 */
export const MAX_OPEN_CASES = 50

/** What a budget check compares: the work already open and how many payments are about to be added. */
export interface OpenCaseLoad {
  /** Cases `new` or `processing`, plus payments that may still become a case. */
  readonly open: number
  /** Payments about to be created. */
  readonly adding: number
}

/**
 * Refuses when the payments about to be created would take the open work past `limit`.
 * @param load - the open work and the payments about to be added
 * @param limit - the cap, `MAX_OPEN_CASES` outside tests
 * @throws ConflictError when `open + adding` exceeds `limit`
 */
export function assertOpenCaseRoom(load: OpenCaseLoad, limit: number): void {
  if (load.open + load.adding <= limit) return

  throw new ConflictError(
    `${load.open} cases and payments are still waiting for the rails or the case processor (limit ${limit}, this request adds ${load.adding}). Wait a moment, then try again.`,
  )
}
