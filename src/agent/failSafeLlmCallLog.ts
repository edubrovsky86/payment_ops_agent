import type { Logger } from '../logger'
import type { LlmCallEntry, LlmCallLog } from './llmCallLog'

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
