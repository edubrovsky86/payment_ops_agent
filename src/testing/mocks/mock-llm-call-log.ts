import type { LlmCallEntry, LlmCallLog } from '../../agent/llm/llm-call-log'
import { attempt } from './attempt'

/** In-memory call log: keeps the entries it was given, in order. */
export class MockLlmCallLog implements LlmCallLog {
  public record(entry: LlmCallEntry): Promise<void> {
    return attempt(() => {
      if (this.failWith) throw this.failWith
      this.entries.push(entry)
    })
  }

  public readonly entries: LlmCallEntry[] = []
  /** When set, `record` rejects with it, to test callers that must survive a failing log. */
  public failWith: Error | undefined
}
