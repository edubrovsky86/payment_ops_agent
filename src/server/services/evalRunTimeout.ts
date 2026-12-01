import { AppError } from '../../errors'
import { HttpStatus } from '../../../contract/api/httpStatus'

/**
 * Waits for `work`, but rejects with `EvalRunTimedOutError` once `ms` have passed. The work itself is not stopped.
 * @param work - the promise to wait for
 * @param ms - the time to wait
 * @returns what `work` returns
 */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  const timeout = AbortSignal.timeout(ms)

  const expired = new Promise<never>((_resolve, reject) => {
    timeout.addEventListener('abort', () => reject(new EvalRunTimedOutError()), { once: true })
  })

  return Promise.race([work, expired])
}

/** A scripted run did not finish in `MOCK_EVAL_TIMEOUT_MS`. */
export class EvalRunTimedOutError extends AppError {
  constructor() {
    super('The eval run took too long', { status: HttpStatus.GatewayTimeout, code: 'eval_run_timed_out' })
  }
}
