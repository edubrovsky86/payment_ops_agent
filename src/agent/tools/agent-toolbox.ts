import { UnknownTokenError } from '../../pseudonym'
import { ToolInputError } from './tools.errors'
import { LlmContentBlockType } from '../llm/llm-client.types'
import { ToolAbortedError } from './tools.errors'

import type { LlmToolResult, LlmToolDefinition, LlmToolUse } from '../llm/llm-client.types'
import type { AgentTool } from './agent-tool'

const UNKNOWN_TOKEN_MESSAGE = 'That is not a token of this case. Copy tokens exactly as written in the evidence.'
/** Longest tool result sent to the model, in characters. A result is a few hundred characters, so this only stops a runaway one. */
export const MAX_TOOL_RESULT_CHARS = 4_000
const TRUNCATED_MARKER = '[TRUNCATED]'
const ABORTED_MESSAGE = 'The run timed out before the tool finished.'
const UNKNOWN_TOOL_MESSAGE = 'Unknown tool. Use only the tools you were given.'
const FAILED_MESSAGE = 'The tool failed. Continue without it or escalate.'

function truncate(content: string): string {
  return content.length <= MAX_TOOL_RESULT_CHARS ? content : content.slice(0, MAX_TOOL_RESULT_CHARS) + TRUNCATED_MARKER
}

function toolResult(use: LlmToolUse, content: string, isError: boolean): LlmToolResult {
  return { type: LlmContentBlockType.LlmToolResult, toolUseId: use.id, content: truncate(content), isError }
}

/** Settles with the promise, or rejects when the signal aborts first. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new ToolAbortedError())

  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new ToolAbortedError())

    signal.addEventListener('abort', onAbort, { once: true })

    work.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort)
    })
  })
}

function describeFailure(error: unknown): string {
  if (error instanceof ToolAbortedError) return ABORTED_MESSAGE
  if (error instanceof UnknownTokenError) return UNKNOWN_TOKEN_MESSAGE
  if (error instanceof ToolInputError) return error.message

  return FAILED_MESSAGE
}

/** The tools of one run: describes them to the model and runs the calls it makes. */
export class AgentToolbox {
  constructor(tools: readonly AgentTool[]) {
    for (const tool of tools) this._byName.set(tool.name, tool)
  }

  /** The tools as the model sees them. */
  public definitions(): readonly LlmToolDefinition[] {
    return [...this._byName.values()].map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputJsonSchema,
    }))
  }

  /**
   * Runs one tool call. Never throws: an unknown tool, bad input or a failing tool becomes an error result.
   * @param use - the model's tool call
   * @param signal - the run's deadline: a tool still running when it aborts becomes an error result
   * @returns the result to send back
   */
  public async run(use: LlmToolUse, signal: AbortSignal): Promise<LlmToolResult> {
    const tool = this._byName.get(use.name)

    if (!tool) return toolResult(use, UNKNOWN_TOOL_MESSAGE, true)

    try {
      return toolResult(use, JSON.stringify(await untilAborted(tool.run(use.input), signal)), false)
    } catch (error) {
      return toolResult(use, describeFailure(error), true)
    }
  }

  private readonly _byName = new Map<string, AgentTool>()
}
