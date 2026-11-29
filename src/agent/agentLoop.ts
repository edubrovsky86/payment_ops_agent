import { escalateProposal, FallbackCause, parseProposal } from './llm'
import { LlmCallOutcome } from './llmCallLog'
import { LlmRole, LlmStopReason } from './llmClient'
import type { CaseId, Proposal } from '../types'
import type { ProposalResult } from './llm'
import type { LlmCallLog } from './llmCallLog'
import type { LlmClient, LlmContentBlock, LlmMessage, LlmRequest, LlmResponse, LlmToolUse } from './llmClient'
import type { AgentToolbox } from './tools/agentToolbox'

/** Model calls one run may make: enough tool calls for the messiest fixture, with room to spare (docs/domain.md). */
export const MAX_AGENT_STEPS = 8

/** One case should never hold a case processor longer than a minute (docs/domain.md). It bounds the whole run. */
export const AGENT_TIMEOUT_MS = 60_000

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
 * The tool-use loop: asks the model, runs the tools it calls, and ends with a validated proposal. Every failure
 * (timeout, step limit, provider error, refusal, invalid output) ends as an `escalate` proposal. `run` never throws.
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
    const conversation: Conversation = { run, messages: [run.firstMessage] }
    let model = this.model
    for (let step = 1; step <= limits.maxSteps; step++) {
      const call = await this._callModel(conversation, signal)
      if (call.type === 'callFailed')
        return fallbackResult(call.cause, call.cause, { model, steps: step, error: call.error })
      model = call.response.model
      if (!isToolTurn(call.response)) return this._finish(conversation, call, { model, steps: step })
      if (step === limits.maxSteps) {
        await this._record(conversation, call, LlmCallOutcome.StepLimit)
        return fallbackResult(LlmCallOutcome.StepLimit, FallbackCause.NotFinished, { model, steps: step })
      }
      await this._record(conversation, call, LlmCallOutcome.ToolUse)
      conversation.messages.push(...(await this._toolTurn(run, call.response)))
    }
    return fallbackResult(LlmCallOutcome.StepLimit, FallbackCause.NotFinished, { model, steps: limits.maxSteps })
  }

  private async _callModel({ run, messages }: Conversation, signal: AbortSignal): Promise<ModelCall> {
    const request: LlmRequest = {
      promptVersion: run.promptVersion,
      system: run.system,
      messages: [...messages],
      tools: run.toolbox.definitions(),
      signal,
    }
    const startedAt = performance.now()
    try {
      const response = await this._client.complete(request)
      return { type: 'modelAnswered', response, latencyMs: elapsedSince(startedAt) }
    } catch (error) {
      const cause = signal.aborted ? FallbackCause.Timeout : FallbackCause.CallFailed
      const call: ModelCall = { type: 'callFailed', cause, error, latencyMs: elapsedSince(startedAt) }
      await this._record({ run, messages }, call, cause)
      return call
    }
  }

  private async _finish(conversation: Conversation, call: ModelAnswered, progress: Progress): Promise<AgentRunResult> {
    const parsed = parseProposal(call.response)
    await this._record(conversation, call, outcomeOf(parsed))
    if (parsed.type === 'proposalParsed') {
      return { proposal: parsed.proposal, outcome: LlmCallOutcome.Proposal, ...progress }
    }
    return fallbackResult(parsed.reason, parsed.reason, { ...progress, error: parsed.cause })
  }

  private async _toolTurn(run: AgentRun, response: LlmResponse): Promise<readonly LlmMessage[]> {
    const results = []
    for (const use of response.content.filter(isToolUse)) results.push(await run.toolbox.run(use))
    return [
      { role: LlmRole.Assistant, content: response.content },
      { role: LlmRole.User, content: results },
    ]
  }

  private async _record({ run, messages }: Conversation, call: ModelCall, outcome: LlmCallOutcome): Promise<void> {
    const answered = call.type === 'modelAnswered' ? call.response : undefined
    await this._callLog.record({
      caseId: run.caseId,
      promptVersion: run.promptVersion,
      model: answered?.model ?? this.model,
      latencyMs: call.latencyMs,
      inputTokens: answered?.usage.inputTokens ?? 0,
      outputTokens: answered?.usage.outputTokens ?? 0,
      ...(answered ? { stopReason: answered.stopReason, scrubbedOutput: answered.content } : {}),
      outcome,
      scrubbedInput: [...messages],
    })
  }
}

/** The run and what has been said so far. */
interface Conversation {
  readonly run: AgentRun
  readonly messages: LlmMessage[]
}

type ModelCall = ModelAnswered | CallFailed

interface ModelAnswered {
  readonly type: 'modelAnswered'
  readonly response: LlmResponse
  readonly latencyMs: number
}

interface CallFailed {
  readonly type: 'callFailed'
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

/** The model wants tools run: it stopped for tool use and asked for at least one. */
function isToolTurn(response: LlmResponse): boolean {
  return response.stopReason === LlmStopReason.ToolUse && response.content.some(isToolUse)
}

function isToolUse(block: LlmContentBlock): block is LlmToolUse {
  return block.type === 'llmToolUse'
}

function outcomeOf(parsed: ProposalResult): LlmCallOutcome {
  return parsed.type === 'proposalParsed' ? LlmCallOutcome.Proposal : parsed.reason
}

function fallbackResult(outcome: LlmCallOutcome, cause: FallbackCause, progress: Progress): AgentRunResult {
  return {
    proposal: escalateProposal(cause),
    outcome,
    model: progress.model,
    steps: progress.steps,
    ...(progress.error === undefined ? {} : { cause: progress.error }),
  }
}

function elapsedSince(startedAt: number): number {
  return Math.round(performance.now() - startedAt)
}
