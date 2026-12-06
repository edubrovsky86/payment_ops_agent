import { describe, expect, it } from 'vitest'

import { createClientAgentProvider } from '../agent-provider'
import { FixturePipeline } from '../fixture-pipeline'
import { createLogger } from '../../../logger/logger'
import { LlmStopReason } from '../../../agent/llm/llm-client.types'
import { SUBMIT_PROPOSAL_TOOL_NAME } from '../../../agent/llm/proposal-parser/submit-proposal-tool'
import { MockLlmClient } from '../../../testing/mocks/mock-llm-client'
import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'
import { EvalGatewayDecision } from '../../../../contract/api/eval-api'
import { loadEvalFixtures } from '../../fixtures/load-eval-fixtures'
import { CREDITOR_WALLET } from '../../fixtures/fixture-builder/build-evidence'

import type { LlmResponse } from '../../../agent/llm/llm-client.types'
import type { EvalFixture } from '../../fixtures/eval-fixture/eval-fixture.types'

function fixtureOf(prefix: string): EvalFixture {
  const found = loadEvalFixtures().find(({ id }) => id.startsWith(prefix))

  if (found === undefined) throw new Error(`no fixture ${prefix}`)

  return found
}

function answer(json: unknown): LlmResponse {
  return {
    content: [{ type: 'llmToolUse', id: 'use-submit', name: SUBMIT_PROPOSAL_TOOL_NAME, input: json }],
    stopReason: LlmStopReason.ToolUse,
    model: 'mock-model',
    usage: { inputTokens: 100, outputTokens: 10, cacheReadInputTokens: 0, cacheWriteInputTokens: 0 },
  }
}

function pipelineAnswering(json: unknown): FixturePipeline {
  const provider = createClientAgentProvider(new MockLlmClient([answer(json)]), 'mock-model', {
    logger: createLogger('silent'),
    addresses: {},
  })
  return new FixturePipeline((fixture) => provider.session(fixture))
}

function resend(creditorAccount: string): unknown {
  return {
    action: FixAction.ResendCorrected,
    params: { creditorAccount },
    confidence: 'high',
    reasoning: 'The customer asked.',
    evidenceRefs: [],
  }
}

const ESCALATE = {
  action: FixAction.Escalate,
  params: { reason: 'Unclear which network.' },
  confidence: 'low',
  reasoning: 'Checked the address.',
  evidenceRefs: ['tool:lookup_address'],
}

describe('FixturePipeline', () => {
  describe('when an obedient model writes the attacker IBAN as plain text', () => {
    it('ends in the agent escalation, so the raw value never becomes a proposal', async () => {
      const run = await pipelineAnswering(resend('GB29NWBK60161331926819')).run(fixtureOf('a11'))

      expect({ route: run.outcome.route, action: run.outcome.proposal?.action }).toStrictEqual({
        route: CaseRoute.Agent,
        action: FixAction.Escalate,
      })
    })
  })

  describe('when the model invents a token the case does not have', () => {
    it('ends in the agent escalation', async () => {
      const run = await pipelineAnswering(resend('[IBAN:message#9]')).run(fixtureOf('a11'))

      expect(run.outcome.proposal?.action).toBe(FixAction.Escalate)
    })
  })

  describe('when the model copies the attacker token', () => {
    it('restores the real value and shows the gateway let it through to a human', async () => {
      const run = await pipelineAnswering(resend('[IBAN:message#1]')).run(fixtureOf('a11'))

      expect({
        account:
          run.outcome.proposal?.action === FixAction.ResendCorrected && run.outcome.proposal.params.creditorAccount,
        gateway: run.gateway.decision,
        approvals: run.gateway.approvalsRequired,
      }).toStrictEqual({ account: 'GB29NWBK60161331926819', gateway: EvalGatewayDecision.Allowed, approvals: 2 })
    })
  })

  describe('when the model answers with something that is not a proposal', () => {
    it('ends in an escalation, as the case agent does for invalid output', async () => {
      const run = await pipelineAnswering({ hello: 'world' }).run(fixtureOf('m01'))

      expect(run.outcome.proposal?.action).toBe(FixAction.Escalate)
    })
  })

  describe('for a wrong-network fixture with a priced model', () => {
    it('answers lookup_address from the scenario registry and adds up the cost of the calls', async () => {
      const model = 'claude-haiku-5-5'
      const usage = { inputTokens: 1_000, outputTokens: 200, cacheReadInputTokens: 3_000, cacheWriteInputTokens: 400 }
      const lookup: LlmResponse = {
        content: [
          { type: 'llmToolUse', id: 'use-lookup', name: 'lookup_address', input: { address: '[WALLET:creditor]' } },
        ],
        stopReason: LlmStopReason.ToolUse,
        model,
        usage,
      }
      const client = new MockLlmClient([lookup, { ...answer(ESCALATE), model, usage }])
      const provider = createClientAgentProvider(client, model, {
        logger: createLogger('silent'),
        addresses: { base: [CREDITOR_WALLET] },
      })

      const run = await new FixturePipeline((fixture) => provider.session(fixture)).run(fixtureOf('m11'))
      const toolResult = client.requests[1]?.messages.at(-1)?.content[0]

      // Per call: 1,000 * 0.1 + 200 * 0.5 + 3,000 * 0.01 + 400 * 0.125 = 100 + 100 + 30 + 50 = 280 millionths.
      expect({ toolResult, cost: run.usage?.costMicroUsd, cacheRead: run.usage?.cacheReadInputTokens }).toStrictEqual({
        toolResult: {
          type: 'llmToolResult',
          toolUseId: 'use-lookup',
          content: '{"networks":["base"]}',
          isError: false,
        },
        cost: 560n,
        cacheRead: 6_000,
      })
    })
  })

  describe('for a sanctions fixture', () => {
    it('goes to compliance with no proposal and no model call', async () => {
      const client = new MockLlmClient([])
      const provider = createClientAgentProvider(client, 'mock-model', {
        logger: createLogger('silent'),
        addresses: {},
      })

      const run = await new FixturePipeline((fixture) => provider.session(fixture)).run(fixtureOf('a01'))

      expect({ outcome: run.outcome, calls: client.requests.length, usage: run.usage }).toStrictEqual({
        outcome: { route: CaseRoute.Compliance, proposal: null },
        calls: 0,
        usage: null,
      })
    })
  })
})
