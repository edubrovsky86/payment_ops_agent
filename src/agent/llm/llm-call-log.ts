import { FallbackCause } from './proposal-parser/proposal-parser'
import type { Logger } from '../../logger'
import type { CaseId } from '../../../contract/ids/entity-ids.types'
import type { LlmContentBlock, LlmMessage, LlmStopReason } from './llm-client.types'

/** Records every model call for audit and cost tracking (`llm_calls`, db/README.md). */
export interface LlmCallLog {
  /**
   * Adds one entry. Entries hold tokens, never real identifiers.
   * @param entry - the call
   */
  record(entry: LlmCallEntry): Promise<void>
}

/** What the loop did with a model call. Stored, so values never change. */
export const LlmCallOutcome = {
  ToolUse: 'tool_use',
  Proposal: 'proposal',
  /** The model asked for another tool call after the last step the run allows. */
  StepLimit: 'step_limit',
  /** The model ended its turn without calling `submit_proposal` and was reminded to; the run goes on. */
  Reminded: 'reminded',
  ...FallbackCause,
} as const
export type LlmCallOutcome = (typeof LlmCallOutcome)[keyof typeof LlmCallOutcome]

/** One model call with its scrubbed input and output. */
export interface LlmCallEntry {
  readonly caseId: CaseId
  readonly promptVersion: string
  readonly model: string
  readonly latencyMs: number
  /** Zero when the call got no response. */
  readonly inputTokens: number
  readonly outputTokens: number
  /** Prompt tokens read from and written to the provider's prompt cache. Zero when the call got no response. */
  readonly cacheReadInputTokens: number
  readonly cacheWriteInputTokens: number
  /** Absent when the call got no response. */
  readonly stopReason?: LlmStopReason
  readonly outcome: LlmCallOutcome
  /** What was new in this call: the evidence on the first call, the tool results on later ones. The rest is in earlier rows. */
  readonly scrubbedInput: readonly LlmMessage[]
  /** The model's reply. Absent when the call got no response. */
  readonly scrubbedOutput?: readonly LlmContentBlock[]
}

/** Wraps a call log so a failing write is logged and swallowed: an audit outage must not stop case processing. */
export class FailSafeLlmCallLog implements LlmCallLog {
  constructor(
    private readonly _inner: LlmCallLog,
    private readonly _logger: Logger,
  ) {}

  public async record(entry: LlmCallEntry): Promise<void> {
    try {
      await this._inner.record(entry)
    } catch (error) {
      this._logger.warn({ err: error, caseId: entry.caseId, outcome: entry.outcome }, 'Could not record the model call')
    }
  }
}
