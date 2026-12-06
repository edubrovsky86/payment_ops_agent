import { LlmRole, LlmStopReason, LlmContentBlockType } from '../llm/llm-client.types'
import { findSubmission } from '../llm/proposal-parser/submit-proposal-tool'

import type { LlmToolUse, LlmContentBlock, LlmMessage, LlmResponse } from '../llm/llm-client.types'

const LAST_STEP_NOTICE = 'This is your last step. Do not call another tool: call submit_proposal now.'

/** Sent when the model ends its turn without `submit_proposal`: tool choice is `auto`, so a call is not guaranteed. */
const SUBMIT_REMINDER = 'You ended your turn without an answer. Call submit_proposal with your final proposal.'

/**
 * Tells the model it has no step left, so it answers instead of asking for another tool. Tools stay in the request:
 * the Messages API refuses a conversation that holds tool calls when no tool is defined.
 */
export function addLastStepNotice(messages: LlmMessage[]): void {
  const last = messages.at(-1)

  if (last?.role !== LlmRole.User) return

  messages[messages.length - 1] = {
    role: LlmRole.User,
    content: [...last.content, { type: LlmContentBlockType.LlmText, text: LAST_STEP_NOTICE }],
  }
}

export function isToolUse(block: LlmContentBlock): block is LlmToolUse {
  return block.type === LlmContentBlockType.LlmToolUse
}

/** The model asked for at least one tool. Every call needs a result in the next message, whatever the stop reason. */
export function isToolTurn(response: LlmResponse): boolean {
  return response.content.some(isToolUse)
}

/**
 * The run ends on this response: the model called `submit_proposal`, was cut off by the output limit, or answered
 * without a tool call on its last step.
 */
export function isFinal(response: LlmResponse, lastStep: boolean): boolean {
  if (findSubmission(response) !== undefined || response.stopReason === LlmStopReason.MaxTokens) return true

  return lastStep && !isToolTurn(response)
}

/**
 * The model's turn, unchanged, and a reminder to call `submit_proposal`. An empty turn is not sent back: the API
 * refuses an assistant message without content.
 */
export function reminderTurn(response: LlmResponse): readonly LlmMessage[] {
  const reminder: LlmMessage = {
    role: LlmRole.User,
    content: [{ type: LlmContentBlockType.LlmText, text: SUBMIT_REMINDER }],
  }

  return response.content.length === 0 ? [reminder] : [{ role: LlmRole.Assistant, content: response.content }, reminder]
}
