import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { LlmCallRepository } from '../../../src/agent/llm/llm-call.repository'
import { LlmCallOutcome } from '../../../src/agent/llm/llm-call-log'
import { LlmStopReason } from '../../../src/agent/llm/llm-client.types'
import { caseIdSchema } from '../../../contract/ids/entity-ids.types'
import { TestDatabases } from '../ledger/test-database'

import type { Database } from '../../../src/db/database'
import type { LlmCallEntry } from '../../../src/agent/llm/llm-call-log'
import type { CaseId } from '../../../contract/ids/entity-ids.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const AMOUNT = 10_000n
const TOKEN_MESSAGE = 'Resend to [IBAN:message#1]'

const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

async function insertCase(db: Database): Promise<CaseId> {
  const id = randomUUID()

  await db
    .insertInto('payments')
    .values({
      id,
      idempotency_key: id,
      rail: 'sepa',
      status: 'failed',
      amount: AMOUNT,
      currency: 'EUR',
      debit_account_id: 'acme_gmbh_eur',
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: 'Hans Becker',
      creditor_account: 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
    })
    .execute()

  await db
    .insertInto('cases')
    .values({ id: `case-${id}`, payment_id: id, status: 'processing', route: 'agent', evidence: {} })
    .execute()

  return caseIdSchema.parse(`case-${id}`)
}

function entry(caseId: CaseId, overrides: Partial<LlmCallEntry>): LlmCallEntry {
  return {
    caseId,
    promptVersion: 'case-agent-test',
    model: 'mock-model',
    latencyMs: 12,
    inputTokens: 100,
    outputTokens: 20,
    cacheReadInputTokens: 1_500,
    cacheWriteInputTokens: 300,
    stopReason: LlmStopReason.EndTurn,
    outcome: LlmCallOutcome.Proposal,
    scrubbedInput: [{ role: 'user', content: [{ type: 'llmText', text: TOKEN_MESSAGE }] }],
    scrubbedOutput: [{ type: 'llmText', text: '{}' }],
    ...overrides,
  }
}

describe('LlmCallRepository', () => {
  describe('record', () => {
    it('stores each call with its prompt version, model, latency, tokens, cache tokens and scrubbed conversation', async () => {
      const { db } = await databases.create()
      const caseId = await insertCase(db)
      const repository = new LlmCallRepository(db)

      await repository.record(entry(caseId, { outcome: LlmCallOutcome.ToolUse, stopReason: LlmStopReason.ToolUse }))
      await repository.record(entry(caseId, {}))

      const calls = await repository.listForCase(caseId)

      expect(calls).toHaveLength(2)

      expect(calls[1]).toStrictEqual({
        model: 'mock-model',
        promptVersion: 'case-agent-test',
        latencyMs: 12,
        inputTokens: 100,
        outputTokens: 20,
        cacheReadInputTokens: 1_500,
        cacheWriteInputTokens: 300,
        stopReason: 'end_turn',
        outcome: 'proposal',
        scrubbedInput: [{ role: 'user', content: [{ type: 'llmText', text: TOKEN_MESSAGE }] }],
        scrubbedOutput: [{ type: 'llmText', text: '{}' }],
      })
    })

    it('stores a call that got no response without stop reason or output', async () => {
      const { db } = await databases.create()
      const caseId = await insertCase(db)
      const repository = new LlmCallRepository(db)

      const failed: LlmCallEntry = {
        caseId,
        promptVersion: 'case-agent-test',
        model: 'mock-model',
        latencyMs: 12,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadInputTokens: 0,
        cacheWriteInputTokens: 0,
        outcome: LlmCallOutcome.Timeout,
        scrubbedInput: [],
      }

      await repository.record(failed)

      expect(await repository.listForCase(caseId)).toMatchObject([
        { outcome: 'timeout', stopReason: null, scrubbedOutput: null, inputTokens: 0 },
      ])
    })

    it('rejects a call for a case that does not exist', async () => {
      const { db } = await databases.create()

      await expect(new LlmCallRepository(db).record(entry(caseIdSchema.parse('missing'), {}))).rejects.toThrow()
    })
  })

  describe('the table', () => {
    it('is append-only: update, delete and truncate are refused', async () => {
      const { db } = await databases.create()
      const caseId = await insertCase(db)

      await new LlmCallRepository(db).record(entry(caseId, {}))

      await expect(db.updateTable('llm_calls').set({ model: 'other' }).execute()).rejects.toThrow(/append-only/)
      await expect(db.deleteFrom('llm_calls').execute()).rejects.toThrow(/append-only/)
      await expect(sql`TRUNCATE llm_calls`.execute(db)).rejects.toThrow(/append-only/)
    })
  })
})
