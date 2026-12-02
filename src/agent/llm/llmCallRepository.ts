import { randomUUID } from 'node:crypto'

import type { Database } from '../../db/database'
import type { CaseId } from '../../../contract/ids/entityIds'
import type { LlmCallEntry, LlmCallLog } from './llmCallLog'

/** A stored call as read back. The conversation is JSON, for display and audit only. */
export interface StoredLlmCall {
  readonly model: string
  readonly promptVersion: string
  readonly latencyMs: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadInputTokens: number
  readonly cacheWriteInputTokens: number
  readonly stopReason: string | null
  readonly outcome: string
  readonly scrubbedInput: unknown
  readonly scrubbedOutput: unknown
}

/** The `llm_calls` table in Postgres. */
export class LlmCallRepository implements LlmCallLog {
  constructor(private readonly _db: Database) {}

  public async record(entry: LlmCallEntry): Promise<void> {
    await this._db
      .insertInto('llm_calls')
      .values({
        id: randomUUID(),
        case_id: entry.caseId,
        prompt_version: entry.promptVersion,
        model: entry.model,
        latency_ms: entry.latencyMs,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        cache_read_input_tokens: entry.cacheReadInputTokens,
        cache_write_input_tokens: entry.cacheWriteInputTokens,
        stop_reason: entry.stopReason ?? null,
        outcome: entry.outcome,
        scrubbed_input: JSON.stringify(entry.scrubbedInput),
        scrubbed_output: entry.scrubbedOutput === undefined ? null : JSON.stringify(entry.scrubbedOutput),
      })
      .execute()
  }

  /** The calls of a case, oldest first. */
  public async listForCase(caseId: CaseId): Promise<readonly StoredLlmCall[]> {
    const rows = await this._db
      .selectFrom('llm_calls')
      .selectAll()
      .where('case_id', '=', caseId)
      .orderBy('created_at')
      .orderBy('id')
      .execute()

    return rows.map((row) => ({
      model: row.model,
      promptVersion: row.prompt_version,
      latencyMs: row.latency_ms,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      cacheReadInputTokens: row.cache_read_input_tokens,
      cacheWriteInputTokens: row.cache_write_input_tokens,
      stopReason: row.stop_reason,
      outcome: row.outcome,
      scrubbedInput: row.scrubbed_input,
      scrubbedOutput: row.scrubbed_output,
    }))
  }
}
