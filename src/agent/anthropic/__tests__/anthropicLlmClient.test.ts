import type { Message, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages'
import { describe, expect, it } from 'vitest'

import { LlmRole, LlmStopReason } from '../../llm/llmClient.types'
import type { LlmRequest } from '../../llm/llmClient.types'
import { AGENT_EFFORT, AnthropicLlmClient, MAX_OUTPUT_TOKENS } from '../anthropicLlmClient'
import { LlmResponseError } from '../anthropicLlmClient.errors'
import { SUBMIT_PROPOSAL_TOOL } from '../../llm/proposalParser/submitProposalTool'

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
    {
      role: LlmRole.Assistant,
      content: [
        { type: 'llmThinking', thinking: '', signature: 'sig-1' },
        { type: 'llmRedactedThinking', data: 'opaque' },
        { type: 'llmToolUse', id: 't1', name: 'get_payment', input: { a: 1 } },
      ],
    },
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
          max_tokens: 16_000,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'medium' },
          system: [{ type: 'text', text: 'be careful', cache_control: { type: 'ephemeral' } }],
          messages: [
            { role: 'user', content: [{ type: 'text', text: 'case [NAME:debtor]' }] },
            {
              role: 'assistant',
              content: [
                { type: 'thinking', thinking: '', signature: 'sig-1' },
                { type: 'redacted_thinking', data: 'opaque' },
                { type: 'tool_use', id: 't1', name: 'get_payment', input: { a: 1 } },
              ],
            },
            {
              role: 'user',
              content: [
                {
                  type: 'tool_result',
                  tool_use_id: 't1',
                  content: 'ok',
                  is_error: false,
                  cache_control: { type: 'ephemeral' },
                },
              ],
            },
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

    describe('prompt caching', () => {
      it('marks the system prompt and the last block of the conversation, nothing else', async () => {
        const { client, bodies } = clientReturning(reply({}))
        const reminder = { type: 'llmText', text: 'Call submit_proposal.' } as const
        const lastUser = REQUEST.messages.at(-1)

        if (lastUser === undefined) throw new Error('REQUEST has messages')

        await client.complete({
          ...REQUEST,
          messages: [...REQUEST.messages.slice(0, -1), { ...lastUser, content: [...lastUser.content, reminder] }],
        })

        const body = bodies[0]
        const marked = JSON.stringify(body).split('"cache_control"').length - 1

        expect(body?.system).toStrictEqual([{ type: 'text', text: 'be careful', cache_control: { type: 'ephemeral' } }])
        expect(body?.messages.at(-1)?.content).toStrictEqual([
          { type: 'tool_result', tool_use_id: 't1', content: 'ok', is_error: false },
          { type: 'text', text: 'Call submit_proposal.', cache_control: { type: 'ephemeral' } },
        ])
        expect(marked).toBe(2)
      })

      it('keeps the cached prefix the same from one step to the next', async () => {
        const { client, bodies } = clientReturning(reply({}))

        await client.complete({ ...REQUEST, messages: REQUEST.messages.slice(0, 1) })
        await client.complete(REQUEST)

        const [first, second] = bodies

        expect(JSON.stringify(second?.tools)).toBe(JSON.stringify(first?.tools))
        expect(JSON.stringify(second?.system)).toBe(JSON.stringify(first?.system))
        expect(second?.messages[0]?.content).toStrictEqual([{ type: 'text', text: 'case [NAME:debtor]' }])
        expect(first?.messages[0]?.content).toStrictEqual([
          { type: 'text', text: 'case [NAME:debtor]', cache_control: { type: 'ephemeral' } },
        ])
      })

      it('reports cache reads and writes, and zero when the API leaves them out', async () => {
        const cached = clientReturning(
          reply({
            usage: {
              input_tokens: 40,
              output_tokens: 7,
              cache_read_input_tokens: 2_100,
              cache_creation_input_tokens: 90,
            },
          } as Partial<Message>),
        )

        expect((await cached.client.complete(REQUEST)).usage).toStrictEqual({
          inputTokens: 40,
          outputTokens: 7,
          cacheReadInputTokens: 2_100,
          cacheWriteInputTokens: 90,
        })
      })
    })

    it('sends a strict tool with its closed schema', async () => {
      const { client, bodies } = clientReturning(reply({}))

      await client.complete({ ...REQUEST, tools: [SUBMIT_PROPOSAL_TOOL] })

      expect(bodies[0]?.tools).toStrictEqual([
        {
          name: 'submit_proposal',
          description: SUBMIT_PROPOSAL_TOOL.description,
          input_schema: {
            type: 'object',
            properties: SUBMIT_PROPOSAL_TOOL.inputSchema['properties'],
            required: ['action', 'params', 'confidence', 'reasoning', 'evidenceRefs'],
            additionalProperties: false,
          },
          strict: true,
        },
      ])
    })

    it('sets the output limit and effort explicitly', () => {
      expect({ MAX_OUTPUT_TOKENS, AGENT_EFFORT }).toStrictEqual({ MAX_OUTPUT_TOKENS: 16_000, AGENT_EFFORT: 'medium' })
    })

    it('keeps thinking blocks whole, so they can be sent back', async () => {
      const { client } = clientReturning(
        reply({
          content: [
            { type: 'thinking', thinking: 'Check the IBAN first.', signature: 'sig-2' },
            { type: 'redacted_thinking', data: 'opaque-2' },
            { type: 'tool_use', id: 't3', name: 'validate_iban', input: { iban: '[IBAN:message#1]' } },
          ],
          stop_reason: 'tool_use',
        } as Partial<Message>),
      )

      expect((await client.complete(REQUEST)).content).toStrictEqual([
        { type: 'llmThinking', thinking: 'Check the IBAN first.', signature: 'sig-2' },
        { type: 'llmRedactedThinking', data: 'opaque-2' },
        { type: 'llmToolUse', id: 't3', name: 'validate_iban', input: { iban: '[IBAN:message#1]' } },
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
        usage: { inputTokens: 12, outputTokens: 7, cacheReadInputTokens: 0, cacheWriteInputTokens: 0 },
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
