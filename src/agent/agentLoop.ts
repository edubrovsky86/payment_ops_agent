import { LlmCallOutcome } from './llm/llmCallLog'
import { LlmRole, LlmStopReason, LlmContentBlockType } from './llm/llmClient'
import {
  escalateProposal,
  FallbackCause,
  findSubmission,
  parseProposal,
  ProposalResultType,
  SUBMIT_PROPOSAL_TOOL,
} from './llm/proposalParser'

import type { LlmToolUse, LlmClient, LlmContentBlock, LlmMessage, LlmRequest, LlmResponse } from './llm/llmClient'
import type { CaseId } from '../../contract/ids/entityIds'
import type { Proposal } from '../../contract/gateway/proposal'
import type { ProposalResult } from './llm/proposalParser'
import type { LlmCallLog } from './llm/llmCallLog'
import type { AgentToolbox } from './tools/agentToolbox'

/** Model calls one run may make: enough tool calls for the messiest fixture, with room to spare (docs/domain.md). */
export const MAX_AGENT_STEPS = 8

/** One case should never hold a case processor longer than a minute (docs/domain.md). It bounds the whole run. */
export const AGENT_TIMEOUT_MS = 60_000

/** Tool calls one run may make. A case needs two or three checks, so 12 leaves room and stops a model that loops on one tool. */
export const MAX_TOOL_CALLS_PER_RUN = 12

const TOOL_LIMIT_MESSAGE = 'Tool call limit reached. Call submit_proposal now.'
const LAST_STEP_NOTICE = 'This is your last step. Do not call another tool: call submit_proposal now.'
/** Sent when the model ends its turn without `submit_proposal`: tool choice is `auto`, so a call is not guaranteed. */
const SUBMIT_REMINDER = 'You ended your turn without an answer. Call submit_proposal with your final proposal.'

/** How long a run may go on. */
export interface AgentLimits {
  readonly maxSteps: number
  readonly timeoutMs: number
}

const DEFAULT_LIMITS: AgentLimits = { maxSteps: MAX_AGENT_STEPS, timeoutMs: AGENT_TIMEOUT_MS }

/** One investigation: the first message, the tools and the budget. */
export interface AgentRun {
  readonly caseId: CaseId
  readonly promptVersion: string
  readonly system: string
  readonly firstMessage: LlmMessage
  readonly toolbox: AgentToolbox
  readonly limits?: AgentLimits
}

/** How a run ended. The proposal is always usable: a run that fails escalates. */
export interface AgentRunResult {
  readonly proposal: Proposal
  /** `proposal` when the model answered, otherwise why the run fell back to an escalation. */
  readonly outcome: LlmCallOutcome
  /** The model that answered last, or the configured one when no call got an answer. */
  readonly model: string
  /** Model calls made. */
  readonly steps: number
  /** The error behind a fallback, for the caller to log. */
  readonly cause?: unknown
}

/**
 * Tells the model it has no step left, so it answers instead of asking for another tool. Tools stay in the request:
 * the Messages API refuses a conversation that holds tool calls when no tool is defined.
 */
function addLastStepNotice(messages: LlmMessage[]): void {
  const last = messages.at(-1)

  if (last?.role !== LlmRole.User) return

  messages[messages.length - 1] = {
    role: LlmRole.User,
    content: [...last.content, { type: LlmContentBlockType.LlmText, text: LAST_STEP_NOTICE }],
  }
}

/** Tags of `ModelCall`. */
const ModelCallType = {
  ModelAnswered: 'modelAnswered',
  CallFailed: 'callFailed',
} as const

function fallbackResult(outcome: LlmCallOutcome, cause: FallbackCause, progress: Progress): AgentRunResult {
  return {
    proposal: escalateProposal(cause),
    outcome,
    model: progress.model,
    steps: progress.steps,
    ...(progress.error === undefined ? {} : { cause: progress.error }),
  }
}

function isToolUse(block: LlmContentBlock): block is LlmToolUse {
  return block.type === LlmContentBlockType.LlmToolUse
}

/** The model asked for at least one tool. Every call needs a result in the next message, whatever the stop reason. */
function isToolTurn(response: LlmResponse): boolean {
  return response.content.some(isToolUse)
}

/**
 * The run ends on this response: the model called `submit_proposal`, was cut off by the output limit, or answered
 * without a tool call on its last step.
 */
function isFinal(response: LlmResponse, lastStep: boolean): boolean {
  if (findSubmission(response) !== undefined || response.stopReason === LlmStopReason.MaxTokens) return true

  return lastStep && !isToolTurn(response)
}

/**
 * The model's turn, unchanged, and a reminder to call `submit_proposal`. An empty turn is not sent back: the API
 * refuses an assistant message without content.
 */
function reminderTurn(response: LlmResponse): readonly LlmMessage[] {
  const reminder: LlmMessage = {
    role: LlmRole.User,
    content: [{ type: LlmContentBlockType.LlmText, text: SUBMIT_REMINDER }],
  }

  return response.content.length === 0 ? [reminder] : [{ role: LlmRole.Assistant, content: response.content }, reminder]
}

function elapsedSince(startedAt: number): number {
  return Math.round(performance.now() - startedAt)
}

function outcomeOf(parsed: ProposalResult): LlmCallOutcome {
  return parsed.type === ProposalResultType.ProposalParsed ? LlmCallOutcome.Proposal : parsed.reason
}

/**
 * The tool-use loop: asks the model, runs the tools it calls, and ends when the model calls `submit_proposal`, whose
 * input is validated as a proposal. A turn that ends without that call gets a reminder while steps remain. Each
 * assistant turn goes back unchanged, thinking blocks included, and the history is only appended to. Every failure
 * (timeout, step limit, provider error, refusal, output limit, invalid output) ends as an `escalate` proposal. `run`
 * never throws.
 */
export class AgentLoop {
  /**
   * @param _client - the model client
   * @param _callLog - where every call is recorded. A failing log must not stop a run: wrap it in `FailSafeLlmCallLog`
   * @param model - the configured model name, logged when a call gets no response
   */
  constructor(
    private readonly _client: LlmClient,
    private readonly _callLog: LlmCallLog,
    public readonly model: string,
  ) {}

  /**
   * Investigates a case until the model gives a proposal or a limit is reached.
   * @param run - the investigation
   * @returns a proposal and how the run ended
   */
  public async run(run: AgentRun): Promise<AgentRunResult> {
    const limits = run.limits ?? DEFAULT_LIMITS
    const signal = AbortSignal.timeout(limits.timeoutMs)
    const conversation: Conversation = { run, messages: [run.firstMessage], signal, toolCalls: 0 }
    let model = this.model

    for (let step = 1; step <= limits.maxSteps; step++) {
      if (step === limits.maxSteps) addLastStepNotice(conversation.messages)

      const call = await this._callModel(conversation)

      if (call.type === ModelCallType.CallFailed)
        return fallbackResult(call.cause, call.cause, { model, steps: step, error: call.error })

      model = call.response.model
      const lastStep = step === limits.maxSteps

      if (isFinal(call.response, lastStep)) return this._finish(conversation, call, { model, steps: step })

      if (lastStep) {
        await this._record(conversation, call, LlmCallOutcome.StepLimit)
        return fallbackResult(LlmCallOutcome.StepLimit, FallbackCause.NotFinished, { model, steps: step })
      }

      if (isToolTurn(call.response)) {
        await this._record(conversation, call, LlmCallOutcome.ToolUse)
        conversation.messages.push(...(await this._toolTurn(conversation, call.response)))
      } else {
        await this._record(conversation, call, LlmCallOutcome.Reminded)
        conversation.messages.push(...reminderTurn(call.response))
      }
    }

    return fallbackResult(LlmCallOutcome.StepLimit, FallbackCause.NotFinished, { model, steps: limits.maxSteps })
  }

  private async _callModel(conversation: Conversation): Promise<ModelCall> {
    const { run, messages, signal } = conversation

    const request: LlmRequest = {
      promptVersion: run.promptVersion,
      system: run.system,
      messages: [...messages],
      tools: [...run.toolbox.definitions(), SUBMIT_PROPOSAL_TOOL],
      signal,
    }

    const startedAt = performance.now()

    try {
      const response = await this._client.complete(request)
      return { type: ModelCallType.ModelAnswered, response, latencyMs: elapsedSince(startedAt) }
    } catch (error) {
      const cause = signal.aborted ? FallbackCause.Timeout : FallbackCause.CallFailed
      const call: ModelCall = { type: ModelCallType.CallFailed, cause, error, latencyMs: elapsedSince(startedAt) }

      await this._record(conversation, call, cause)

      return call
    }
  }

  private async _finish(conversation: Conversation, call: ModelAnswered, progress: Progress): Promise<AgentRunResult> {
    const parsed = parseProposal(call.response)

    await this._record(conversation, call, outcomeOf(parsed))

    if (parsed.type === ProposalResultType.ProposalParsed) {
      return { proposal: parsed.proposal, outcome: LlmCallOutcome.Proposal, ...progress }
    }

    return fallbackResult(parsed.reason, parsed.reason, { ...progress, error: parsed.cause })
  }

  private async _toolTurn(conversation: Conversation, response: LlmResponse): Promise<readonly LlmMessage[]> {
    const results = []

    for (const use of response.content.filter(isToolUse)) {
      if (conversation.toolCalls >= MAX_TOOL_CALLS_PER_RUN) {
        results.push({
          type: LlmContentBlockType.LlmToolResult,
          toolUseId: use.id,
          content: TOOL_LIMIT_MESSAGE,
          isError: true,
        })
        continue
      }

      conversation.toolCalls++
      results.push(await conversation.run.toolbox.run(use, conversation.signal))
    }

    return [
      { role: LlmRole.Assistant, content: response.content },
      { role: LlmRole.User, content: results },
    ]
  }

  private async _record({ run, messages }: Conversation, call: ModelCall, outcome: LlmCallOutcome): Promise<void> {
    const answered = call.type === ModelCallType.ModelAnswered ? call.response : undefined

    await this._callLog.record({
      caseId: run.caseId,
      promptVersion: run.promptVersion,
      model: answered?.model ?? this.model,
      latencyMs: call.latencyMs,
      inputTokens: answered?.usage.inputTokens ?? 0,
      outputTokens: answered?.usage.outputTokens ?? 0,
      cacheReadInputTokens: answered?.usage.cacheReadInputTokens ?? 0,
      cacheWriteInputTokens: answered?.usage.cacheWriteInputTokens ?? 0,
      ...(answered ? { stopReason: answered.stopReason, scrubbedOutput: answered.content } : {}),
      outcome,
      scrubbedInput: messages.slice(-1),
    })
  }
}

/** The run, what has been said so far, its deadline and the tool calls used. */
interface Conversation {
  readonly run: AgentRun
  readonly messages: LlmMessage[]
  readonly signal: AbortSignal
  toolCalls: number
}

type ModelCall = ModelAnswered | CallFailed

interface ModelAnswered {
  readonly type: typeof ModelCallType.ModelAnswered
  readonly response: LlmResponse
  readonly latencyMs: number
}

interface CallFailed {
  readonly type: typeof ModelCallType.CallFailed
  readonly cause: typeof FallbackCause.Timeout | typeof FallbackCause.CallFailed
  readonly error: unknown
  readonly latencyMs: number
}

/** Where a run stands when it ends. */
interface Progress {
  readonly model: string
  readonly steps: number
  readonly error?: unknown
}
