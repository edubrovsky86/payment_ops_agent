import type { Message, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages'
import { describe, expect, it } from 'vitest'

import { LlmRole, LlmStopReason } from '../../llmClient'
import type { LlmRequest } from '../../llmClient'
import { AnthropicLlmClient } from '../anthropicLlmClient'
import { LlmResponseError } from '../llmErrors'

const MODEL = 'claude-test'

function reply(overrides: Partial<Message>): Message {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: MODEL,
    content: [{ type: 'text', text: '{}', citations: null }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 12, output_tokens: 7 },
    ...overrides,
  } as Message
}

function clientReturning(message: Message): { client: AnthropicLlmClient; bodies: MessageCreateParamsNonStreaming[] } {
  const bodies: MessageCreateParamsNonStreaming[] = []

  const api = {
    create: (body: MessageCreateParamsNonStreaming): Promise<Message> => {
      bodies.push(body)
      return Promise.resolve(message)
    },
  }

  return { client: new AnthropicLlmClient(api, MODEL), bodies }
}

const REQUEST: LlmRequest = {
  promptVersion: 'v1',
  system: 'be careful',
  messages: [
    { role: LlmRole.User, content: [{ type: 'llmText', text: 'case [NAME:debtor]' }] },
    { role: LlmRole.Assistant, content: [{ type: 'llmToolUse', id: 't1', name: 'get_payment', input: { a: 1 } }] },
    {
      role: LlmRole.User,
      content: [{ type: 'llmToolResult', toolUseId: 't1', content: 'ok', isError: false }],
    },
  ],
  tools: [{ name: 'get_payment', description: 'Reads a payment', inputSchema: { properties: {} } }],
  signal: AbortSignal.timeout(1_000),
}

describe('AnthropicLlmClient', () => {
  describe('complete', () => {
    it('maps the request to the Messages API', async () => {
      const { client, bodies } = clientReturning(reply({}))

      await client.complete(REQUEST)

      expect(bodies).toStrictEqual([
        {
          model: MODEL,
          max_tokens: 2_000,
          system: 'be careful',
          messages: [
            { role: 'user', content: [{ type: 'text', text: 'case [NAME:debtor]' }] },
            { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'get_payment', input: { a: 1 } }] },
            { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok', is_error: false }] },
          ],
          tools: [
            {
              name: 'get_payment',
              description: 'Reads a payment',
              input_schema: { type: 'object', properties: {}, required: null },
            },
          ],
        },
      ])
    })

    it('maps text, tool calls, stop reason and token usage', async () => {
      const { client } = clientReturning(
        reply({
          content: [
            { type: 'text', text: 'looking', citations: null },
            { type: 'tool_use', id: 't2', name: 'get_events', input: {} },
          ],
          stop_reason: 'tool_use',
        } as Partial<Message>),
      )

      expect(await client.complete(REQUEST)).toStrictEqual({
        content: [
          { type: 'llmText', text: 'looking' },
          { type: 'llmToolUse', id: 't2', name: 'get_events', input: {} },
        ],
        stopReason: LlmStopReason.ToolUse,
        model: MODEL,
        usage: { inputTokens: 12, outputTokens: 7 },
      })
    })

    it('passes the abort signal to the SDK', async () => {
      const signals: AbortSignal[] = []

      const api = {
        create: (
          _body: MessageCreateParamsNonStreaming,
          options: { readonly signal: AbortSignal },
        ): Promise<Message> => {
          signals.push(options.signal)
          return Promise.resolve(reply({}))
        },
      }

      await new AnthropicLlmClient(api, MODEL).complete(REQUEST)
      expect(signals).toStrictEqual([REQUEST.signal])
    })

    it('maps max_tokens', async () => {
      const { client } = clientReturning(reply({ stop_reason: 'max_tokens' }))
      expect((await client.complete(REQUEST)).stopReason).toBe(LlmStopReason.MaxTokens)
    })

    it('rejects a refusal', async () => {
      const { client } = clientReturning(reply({ stop_reason: 'refusal' }))
      await expect(client.complete(REQUEST)).rejects.toThrow(LlmResponseError)
    })
  })
})
