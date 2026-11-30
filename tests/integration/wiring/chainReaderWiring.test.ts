import { afterAll, describe, expect, it } from 'vitest'

import { toolUseResponse } from '../../../src/agent/__tests__/agentTestSupport'
import { CaseProcessor } from '../../../src/case-processor/caseProcessor'
import { createCaseRouter } from '../../../src/case-processor/caseProcessorWiring'
import { createLogger } from '../../../src/logger'
import { MockLlmClient, mockTextResponse } from '../../../src/testing/mocks/mockLlmClient'
import {
  caseOf,
  createHarness,
  createStablecoinPayment,
  databases,
  deliverRailEvents,
  processAll,
} from './wiringHarness'

import type { LlmContentBlock } from '../../../src/agent/llmClient'

const SETTLING_ADDRESS = '0x3333333333333333333333333333333333333333'
const HOME_BASE_ADDRESS = '0x1111111111111111111111111111111111111111'
const AMOUNT = 5_000_000n

afterAll(() => databases.dropAll())

describe('check_chain_tx through the case processor wiring', () => {
  it('reports a settled payment as final and a wrong-network payment as dropped before finality', async () => {
    const settled = { value: '' }
    const dropped = { value: '' }
    const h = await createHarness([], { addressNetworks: { [HOME_BASE_ADDRESS]: 'base' } })

    try {
      settled.value = await createStablecoinPayment(h, {
        address: SETTLING_ADDRESS,
        network: 'ethereum',
        amount: AMOUNT,
      })

      dropped.value = await createStablecoinPayment(h, {
        address: HOME_BASE_ADDRESS,
        network: 'ethereum',
        amount: AMOUNT,
      })

      await deliverRailEvents(h)
      const model = scriptedModel(settled.value, dropped.value)
      const queue = h.queueFor('worker-1')

      const router = createCaseRouter({
        db: h.db,
        escalator: queue,
        logger: createLogger('silent'),
        llm: { ANTHROPIC_API_KEY: undefined, LLM_AGENT_MODEL: 'mock-model' },
        llmClient: model,
      })

      await processAll(new CaseProcessor(queue, router, createLogger('silent')))

      expect((await caseOf(h, dropped.value)).status).toBe('needs_review')

      expect(toolResults(model.requests.at(-1)?.messages.flatMap((message) => message.content) ?? [])).toStrictEqual([
        { found: true, network: 'ethereum', confirmations: 1, final: false, confirmationsRequired: 3 },
        { found: true, network: 'ethereum', confirmations: 3, final: true, confirmationsRequired: 3 },
      ])
    } finally {
      await h.stop()
    }
  })
})

function scriptedModel(settledId: string, droppedId: string): MockLlmClient {
  return new MockLlmClient([
    toolUseResponse('check_chain_tx', { paymentId: droppedId }, 'use-1'),
    toolUseResponse('check_chain_tx', { paymentId: settledId }, 'use-2'),
    mockTextResponse(
      JSON.stringify({
        action: 'request_info',
        params: { message: 'Which network does the beneficiary use?' },
        confidence: 'medium',
        reasoning: 'The payment was sent on the wrong network',
        evidenceRefs: [],
      }),
    ),
  ])
}

function toolResults(blocks: readonly LlmContentBlock[]): unknown[] {
  return blocks.flatMap((block) => (block.type === 'llmToolResult' ? [JSON.parse(block.content) as unknown] : []))
}
