import Anthropic from '@anthropic-ai/sdk'
import { AnthropicLlmClient } from './anthropicLlmClient'

import type { LlmClient } from '../llm/llmClient.types'

/** The client never retries on its own: the caller's deadline covers the whole call and a failure escalates. */
export const SDK_MAX_RETRIES = 0

/** What the Anthropic client needs to know. */
export interface AnthropicLlmClientConfig {
  readonly apiKey: string
  readonly model: string
}

/**
 * Builds the client for the real API.
 * @param config - API key and model, read from `src/config/env.ts` by the caller
 * @returns an `LlmClient` that calls Anthropic
 */
export function createAnthropicLlmClient(config: AnthropicLlmClientConfig): LlmClient {
  const sdk = new Anthropic({ apiKey: config.apiKey, maxRetries: SDK_MAX_RETRIES })
  return new AnthropicLlmClient({ create: (body, options) => sdk.messages.create(body, options) }, config.model)
}
