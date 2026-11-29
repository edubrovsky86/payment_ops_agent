/** The provider answered with something the agent cannot use (for example a refusal). */
export class LlmResponseError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'LlmResponseError'
  }
}
