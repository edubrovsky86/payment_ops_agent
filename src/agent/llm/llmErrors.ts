import { AppError } from '../../errors'

/** HTTP status when the provider answers with something unusable. */
const BAD_GATEWAY_STATUS = 502

/** The provider answered with something the agent cannot use (for example a refusal). */
export class LlmResponseError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: BAD_GATEWAY_STATUS, code: 'llm_response_error' }, options)
  }
}
