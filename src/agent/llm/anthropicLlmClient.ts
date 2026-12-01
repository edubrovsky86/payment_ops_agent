import Anthropic from '@anthropic-ai/sdk'

import { AppError, assertNever } from '../../errors'
import { LlmStopReason, LlmContentBlockType } from '../llmClient'

import type {
  ContentBlock,
  ContentBlockParam,
  Message,
  MessageCreateParamsNonStreaming,
  MessageParam,
  StopReason,
  Tool,
} from '@anthropic-ai/sdk/resources/messages'
import type {
  LlmClient,
  LlmContentBlock,
  LlmMessage,
  LlmRequest,
  LlmResponse,
  LlmStopReason as StopReasonValue,
  LlmToolDefinition,
} from '../llmClient'

/** Content block types of the Anthropic Messages API. */
const AnthropicBlockType = {
  Text: 'text',
  Thinking: 'thinking',
  RedactedThinking: 'redacted_thinking',
  ToolUse: 'tool_use',
  ToolResult: 'tool_result',
} as const
/** The JSON Schema type of a tool's input, which the API requires to be an object. */
const TOOL_INPUT_SCHEMA_TYPE = 'object'
/**
 * Longest reply per call, thinking included: thinking tokens count against it. A tool call or a proposal is a few
 * hundred tokens; the rest is room for adaptive thinking, so a step is not cut off mid-thought. About 16,000 keeps
 * a non-streaming call under the SDK's HTTP timeout.
 */
export const MAX_OUTPUT_TOKENS = 16_000
/**
 * How hard the model thinks. Set explicitly because the default differs by model (`high` on Sonnet 5.5, `medium`
 * on Opus 5.5). `medium` is the starting point for multi-step tool use; change it only on a measured eval run.
 */
export const AGENT_EFFORT = 'medium'
/** Adaptive thinking: the model decides per step how much to think. Sent explicitly, since older models default to none. */
const ADAPTIVE_THINKING = 'adaptive'

/** The client never retries on its own: the caller's deadline covers the whole call and a failure escalates. */
const SDK_MAX_RETRIES = 0

/** HTTP status when the provider answers with something unusable. */
const BAD_GATEWAY_STATUS = 502

/** The provider answered with something the agent cannot use (for example a refusal). */
export class LlmResponseError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: BAD_GATEWAY_STATUS, code: 'llm_response_error' }, options)
  }
}

/** The one SDK call this client makes, so tests can pass a mock. */
export interface MessagesApi {
  create(body: MessageCreateParamsNonStreaming, options: { readonly signal: AbortSignal }): Promise<Message>
}

/** What the Anthropic client needs to know. */
export interface AnthropicLlmClientConfig {
  readonly apiKey: string
  readonly model: string
}

/** `LlmClient` backed by the Anthropic Messages API. The request's abort signal bounds the whole call. */
export class AnthropicLlmClient implements LlmClient {
  constructor(messages: MessagesApi, model: string) {
    this._messages = messages
    this._model = model
  }

  public async complete(request: LlmRequest): Promise<LlmResponse> {
    const message = await this._messages.create(
      {
        model: this._model,
        max_tokens: MAX_OUTPUT_TOKENS,
        thinking: { type: ADAPTIVE_THINKING },
        output_config: { effort: AGENT_EFFORT },
        system: request.system,
        messages: request.messages.map(toMessageParam),
        tools: request.tools.map(toTool),
      },
      { signal: request.signal },
    )

    return toResponse(message)
  }

  private readonly _messages: MessagesApi
  private readonly _model: string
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

function toMessageParam(message: LlmMessage): MessageParam {
  return { role: message.role, content: message.content.map(toContentBlockParam) }
}

function toContentBlockParam(block: LlmContentBlock): ContentBlockParam {
  switch (block.type) {
    case LlmContentBlockType.LlmText:
      return { type: AnthropicBlockType.Text, text: block.text }
    case LlmContentBlockType.LlmThinking:
      return { type: AnthropicBlockType.Thinking, thinking: block.thinking, signature: block.signature }
    case LlmContentBlockType.LlmRedactedThinking:
      return { type: AnthropicBlockType.RedactedThinking, data: block.data }
    case LlmContentBlockType.LlmToolUse:
      return { type: AnthropicBlockType.ToolUse, id: block.id, name: block.name, input: block.input }
    case LlmContentBlockType.LlmToolResult:
      return {
        type: AnthropicBlockType.ToolResult,
        tool_use_id: block.toolUseId,
        content: block.content,
        is_error: block.isError,
      }
    default:
      return assertNever(block)
  }
}

function toTool(tool: LlmToolDefinition): Tool {
  const additionalProperties = tool.inputSchema['additionalProperties']

  return {
    name: tool.name,
    description: tool.description,
    input_schema: {
      type: TOOL_INPUT_SCHEMA_TYPE,
      properties: tool.inputSchema['properties'],
      required: requiredFields(tool),
      ...(additionalProperties === undefined ? {} : { additionalProperties }),
    },
    ...(tool.strict === undefined ? {} : { strict: tool.strict }),
  }
}

function requiredFields(tool: LlmToolDefinition): string[] | null {
  const required = tool.inputSchema['required']
  return Array.isArray(required) ? required.filter((name): name is string => typeof name === 'string') : null
}

function toResponse(message: Message): LlmResponse {
  return {
    content: message.content.flatMap(toContentBlock),
    stopReason: toStopReason(message.stop_reason),
    model: message.model,
    usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
  }
}

/** Thinking blocks are kept whole, so the loop can send them back. Server-side tool blocks are not used and are dropped. */
function toContentBlock(block: ContentBlock): readonly LlmContentBlock[] {
  if (block.type === AnthropicBlockType.Text) return [{ type: LlmContentBlockType.LlmText, text: block.text }]
  if (block.type === AnthropicBlockType.Thinking)
    return [{ type: LlmContentBlockType.LlmThinking, thinking: block.thinking, signature: block.signature }]
  if (block.type === AnthropicBlockType.RedactedThinking)
    return [{ type: LlmContentBlockType.LlmRedactedThinking, data: block.data }]
  if (block.type === AnthropicBlockType.ToolUse)
    return [{ type: LlmContentBlockType.LlmToolUse, id: block.id, name: block.name, input: block.input }]

  return []
}

const STOP_REASONS: Readonly<Partial<Record<StopReason, StopReasonValue>>> = {
  end_turn: LlmStopReason.EndTurn,
  stop_sequence: LlmStopReason.EndTurn,
  tool_use: LlmStopReason.ToolUse,
  max_tokens: LlmStopReason.MaxTokens,
}

function toStopReason(reason: StopReason | null): StopReasonValue {
  const mapped = reason === null ? undefined : STOP_REASONS[reason]

  if (mapped === undefined) throw new LlmResponseError(`Unusable stop reason: ${String(reason)}`)

  return mapped
}
