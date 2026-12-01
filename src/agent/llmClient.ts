/** Calls a language model. The only way the agent reaches one, so tests inject a mock. */
export interface LlmClient {
  /**
   * Sends one request and waits for the full response. Rejects when `request.signal` aborts.
   * @param request - prompt, messages, tools and the abort signal
   * @returns the model's reply with token usage
   */
  complete(request: LlmRequest): Promise<LlmResponse>
}

/** One model call. The system prompt and messages hold tokens, never raw personal data. */
export interface LlmRequest {
  readonly promptVersion: string
  readonly system: string
  readonly messages: readonly LlmMessage[]
  readonly tools: readonly LlmToolDefinition[]
  readonly signal: AbortSignal
}

/** A message in the conversation. */
export interface LlmMessage {
  readonly role: LlmRole
  readonly content: readonly LlmContentBlock[]
}

/** Who sent a message. */
export const LlmRole = {
  User: 'user',
  Assistant: 'assistant',
} as const
export type LlmRole = (typeof LlmRole)[keyof typeof LlmRole]

/** A piece of a message. */
export type LlmContentBlock = LlmText | LlmToolUse | LlmToolResult

/** Tags of `LlmContentBlock`. */
export const LlmContentBlockType = {
  LlmText: 'llmText',
  LlmToolUse: 'llmToolUse',
  LlmToolResult: 'llmToolResult',
} as const

/** Plain text. */
export interface LlmText {
  readonly type: typeof LlmContentBlockType.LlmText
  readonly text: string
}

/** The model asks for a tool to run. */
export interface LlmToolUse {
  readonly type: typeof LlmContentBlockType.LlmToolUse
  readonly id: string
  readonly name: string
  readonly input: unknown
}

/** The result of a tool, sent back to the model. */
export interface LlmToolResult {
  readonly type: typeof LlmContentBlockType.LlmToolResult
  readonly toolUseId: string
  readonly content: string
  readonly isError: boolean
}

/** A tool the model may call. Tools are read-only: none can write to the ledger. */
export interface LlmToolDefinition {
  readonly name: string
  readonly description: string
  readonly inputSchema: Readonly<Record<string, unknown>>
}

/** The model's reply. */
export interface LlmResponse {
  readonly content: readonly LlmContentBlock[]
  readonly stopReason: LlmStopReason
  readonly model: string
  readonly usage: LlmUsage
}

/** Why the model stopped. */
export const LlmStopReason = {
  EndTurn: 'end_turn',
  ToolUse: 'tool_use',
  MaxTokens: 'max_tokens',
} as const
export type LlmStopReason = (typeof LlmStopReason)[keyof typeof LlmStopReason]

/** Tokens used by one call, for cost tracking. */
export interface LlmUsage {
  readonly inputTokens: number
  readonly outputTokens: number
}
