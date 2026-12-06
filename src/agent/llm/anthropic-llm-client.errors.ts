import { HttpStatus } from '../../../contract/api/http-status.consts'
import { AppError } from '../../../contract/errors/app.errors'

/** The provider answered with something the agent cannot use (for example a refusal). */
export class LlmResponseError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.BadGateway, code: 'llm_response_error' }, options)
  }
}
