import { describe, expect, it } from 'vitest'

import { LlmStopReason, LlmContentBlockType } from '../../../agent/llm/llm-client.types'

import type { LlmClient, LlmRequest } from '../../../agent/llm/llm-client.types'

const TEST_TIMEOUT_MS = 5_000

function request(signal: AbortSignal): LlmRequest {
  return {
    promptVersion: 'contract-test',
    system: 'Answer briefly.',
    messages: [{ role: 'user', content: [{ type: LlmContentBlockType.LlmText, text: 'Say hello.' }] }],
    tools: [],
    signal,
  }
}

/**
 * Registers the contract every `LlmClient` must pass, the mock and the real one.
 * @param name - name of the implementation under test
 * @param createClient - builds a client that answers a plain text request
 */
export function describeLlmClientContract(name: string, createClient: () => Promise<LlmClient>): void {
  describe(`${name} LLM client contract`, () => {
    it('returns content, a stop reason, the model name and non-negative token usage', async () => {
      const client = await createClient()

      const response = await client.complete(request(AbortSignal.timeout(TEST_TIMEOUT_MS)))

      expect(response.content.length).toBeGreaterThan(0)
      expect(Object.values(LlmStopReason)).toContain(response.stopReason)
      expect(response.model).not.toBe('')
      expect(response.usage.inputTokens).toBeGreaterThanOrEqual(0)
      expect(response.usage.outputTokens).toBeGreaterThanOrEqual(0)
    })

    it('rejects when the signal is already aborted', async () => {
      const client = await createClient()

      await expect(client.complete(request(AbortSignal.abort()))).rejects.toThrow()
    })
  })
}
