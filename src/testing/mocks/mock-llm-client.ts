import { MockLlmScriptExhaustedError } from './mock-llm-client.errors'

import type { LlmClient, LlmRequest, LlmResponse } from '../../agent/llm/llm-client.types'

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
