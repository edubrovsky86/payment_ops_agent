import { LlmStopReason, LlmContentBlockType } from '../../agent/llm/llm-client.types'

import type { LlmResponse } from '../../agent/llm/llm-client.types'

export const MOCK_MODEL = 'mock-model'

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
