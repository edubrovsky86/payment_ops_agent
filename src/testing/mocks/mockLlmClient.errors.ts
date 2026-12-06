/** Thrown when a `MockLlmClient` is called more often than it has scripted responses. */
export class MockLlmScriptExhaustedError extends Error {
  constructor() {
    super('MockLlmClient has no scripted response left')
    this.name = 'MockLlmScriptExhaustedError'
  }
}
