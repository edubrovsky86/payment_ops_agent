import { UnknownTokenError } from '../../pseudonym'
import { ToolInputError } from './toolInputError'
import type { LlmToolDefinition, LlmToolResult, LlmToolUse } from '../llmClient'
import type { AgentTool } from './agentTool'

const UNKNOWN_TOKEN_MESSAGE = 'That is not a token of this case. Copy tokens exactly as written in the evidence.'
const UNKNOWN_TOOL_MESSAGE = 'Unknown tool. Use only the tools you were given.'
const FAILED_MESSAGE = 'The tool failed. Continue without it or escalate.'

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
   * @returns the result to send back
   */
  public async run(use: LlmToolUse): Promise<LlmToolResult> {
    const tool = this._byName.get(use.name)
    if (!tool) return toolResult(use, UNKNOWN_TOOL_MESSAGE, true)
    try {
      return toolResult(use, JSON.stringify(await tool.run(use.input)), false)
    } catch (error) {
      return toolResult(use, describeFailure(error), true)
    }
  }

  private readonly _byName = new Map<string, AgentTool>()
}

function describeFailure(error: unknown): string {
  if (error instanceof UnknownTokenError) return UNKNOWN_TOKEN_MESSAGE
  if (error instanceof ToolInputError) return error.message
  return FAILED_MESSAGE
}

function toolResult(use: LlmToolUse, content: string, isError: boolean): LlmToolResult {
  return { type: 'llmToolResult', toolUseId: use.id, content, isError }
}
