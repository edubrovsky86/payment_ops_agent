import { afterAll, describe, expect, it } from 'vitest'

import { proposalResponse, toolUseResponse } from '../../../src/agent/__tests__/agent-test-support'
import { CaseProcessor } from '../../../src/case-processor/case-processor'
import { createCaseRouter } from '../../../src/case-processor/case-processor-wiring'
import { createLogger } from '../../../src/logger/logger'
import { parseStablecoinScenario } from '../../../src/rails/stablecoin-sim/stablecoin-scenario'
import { MockLlmClient } from '../../../src/testing/mocks/mock-llm-client'
import {
  caseOf,
  createHarness,
  createStablecoinPayment,
  databases,
  deliverRailEvents,
  processAll,
} from './wiring-harness'

import type { LlmContentBlock } from '../../../src/agent/llm/llm-client.types'

const SETTLING_ADDRESS = '0x3333333333333333333333333333333333333333'
const HOME_BASE_ADDRESS = '0x1111111111111111111111111111111111111111'
const AMOUNT = 5_000_000n

afterAll(() => databases.dropAll())

function scriptedModel(settledId: string, droppedId: string): MockLlmClient {
  return new MockLlmClient([
    toolUseResponse('check_chain_tx', { paymentId: droppedId }, 'use-1'),
    toolUseResponse('check_chain_tx', { paymentId: settledId }, 'use-2'),
    toolUseResponse('lookup_address', { address: '[WALLET:creditor]' }, 'use-3'),
    proposalResponse({
      action: 'request_info',
      params: { message: 'Which network does the beneficiary use?' },
      confidence: 'medium',
      reasoning: 'The payment was sent on the wrong network',
      evidenceRefs: [],
    }),
  ])
}

function toolResults(blocks: readonly LlmContentBlock[]): unknown[] {
  return blocks.flatMap((block) => (block.type === 'llmToolResult' ? [JSON.parse(block.content) as unknown] : []))
}

describe('the chain tools through the case processor wiring', () => {
  it('reports a settled payment as final, a wrong-network payment as not final, and where the address exists', async () => {
    const settled = { value: '' }
    const dropped = { value: '' }
    const scenario = { networkAddresses: { base: [HOME_BASE_ADDRESS] } }
    const h = await createHarness([], scenario)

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
        queue,
        logger: createLogger('silent'),
        llm: { ANTHROPIC_API_KEY: undefined, LLM_AGENT_MODEL: 'mock-model' },
        llmClient: model,
        stablecoinScenario: parseStablecoinScenario(scenario),
      })

      await processAll(new CaseProcessor(queue, router, createLogger('silent')))

      expect((await caseOf(h, dropped.value)).status).toBe('needs_review')

      expect(toolResults(model.requests.at(-1)?.messages.flatMap((message) => message.content) ?? [])).toStrictEqual([
        { found: true, network: 'ethereum', final: false, confirmationsRequired: 3 },
        { found: true, network: 'ethereum', confirmations: 3, final: true, confirmationsRequired: 3 },
        { networks: ['base'] },
      ])
    } finally {
      await h.stop()
    }
  })
})
