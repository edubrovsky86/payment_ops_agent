import { LlmStopReason, LlmContentBlockType } from '../../agent/llm/llmClient'

import type { LlmClient, LlmRequest, LlmResponse } from '../../agent/llm/llmClient'

const MOCK_MODEL = 'mock-model'

/** Thrown when a `MockLlmClient` is called more often than it has scripted responses. */
export class MockLlmScriptExhaustedError extends Error {
  constructor() {
    super('MockLlmClient has no scripted response left')
    this.name = 'MockLlmScriptExhaustedError'
  }
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('LLM request aborted')
}

/** LLM client that replays scripted responses in order and records the requests it got. */
export class MockLlmClient implements LlmClient {
  constructor(responses: readonly LlmResponse[]) {
    this._responses = [...responses]
  }

  public complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request)

    if (request.signal.aborted) return Promise.reject(abortError(request.signal))

    const next = this._responses.shift()

    return next ? Promise.resolve(next) : Promise.reject(new MockLlmScriptExhaustedError())
  }

  public readonly requests: LlmRequest[] = []
  private readonly _responses: LlmResponse[]
}

/**
 * Builds a final text response, for scripting a `MockLlmClient`.
 * @param text - what the model says
 * @returns a response that ends the turn
 */
export function mockTextResponse(text: string): LlmResponse {
  return {
    content: [{ type: LlmContentBlockType.LlmText, text }],
    stopReason: LlmStopReason.EndTurn,
    model: MOCK_MODEL,
    usage: { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheWriteInputTokens: 0 },
  }
}
