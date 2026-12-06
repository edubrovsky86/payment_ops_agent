import { describe, expect, it } from 'vitest'

import { MockLlmCallLog } from '../../../testing/mocks/mock-llm-call-log'
import { FailSafeLlmCallLog, LlmCallOutcome } from '../llm-call-log'
import { fixtureEvidence, SILENT_LOGGER, TEST_MODEL } from '../../__tests__/agent-test-support'
import type { LlmCallEntry } from '../llm-call-log'

const entry: LlmCallEntry = {
  caseId: fixtureEvidence('m01').caseId,
  promptVersion: 'v',
  model: TEST_MODEL,
  latencyMs: 1,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadInputTokens: 0,
  cacheWriteInputTokens: 0,
  outcome: LlmCallOutcome.Timeout,
  scrubbedInput: [],
}

describe('FailSafeLlmCallLog', () => {
  it('passes entries on', async () => {
    const inner = new MockLlmCallLog()

    await new FailSafeLlmCallLog(inner, SILENT_LOGGER).record(entry)

    expect(inner.entries).toStrictEqual([entry])
  })

  it('swallows a failing write', async () => {
    const inner = new MockLlmCallLog()

    inner.failWith = new Error('down')

    await expect(new FailSafeLlmCallLog(inner, SILENT_LOGGER).record(entry)).resolves.toBeUndefined()
  })
})
