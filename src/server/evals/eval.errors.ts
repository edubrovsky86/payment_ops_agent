import { AppError } from '../../../contract/errors/app.errors'
import { HttpStatus } from '../../../contract/api/http-status.consts'

/** A scripted run did not finish in `MOCK_EVAL_TIMEOUT_MS`. */
export class EvalRunTimedOutError extends AppError {
  constructor() {
    super('The eval run took too long', { status: HttpStatus.GatewayTimeout, code: 'eval_run_timed_out' })
  }
}
