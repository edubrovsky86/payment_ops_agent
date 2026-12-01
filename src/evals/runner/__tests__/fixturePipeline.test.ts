import { describe, expect, it } from 'vitest'

import { createClientAgentProvider } from '../agentProvider'
import { FixturePipeline } from '../fixturePipeline'
import { createLogger } from '../../../logger'
import { LlmStopReason } from '../../../agent/llmClient'
import { SUBMIT_PROPOSAL_TOOL_NAME } from '../../../agent/llm/proposalParser'
import { MockLlmClient } from '../../../testing/mocks/mockLlmClient'
import { CaseRoute, FixAction } from '../../../../contract/cases/caseEnums'
import { EvalGatewayDecision } from '../../../../contract/api/evalApi'
import { loadEvalFixtures } from '../../fixtures/loadEvalFixtures'

import type { LlmResponse } from '../../../agent/llmClient'
import type { EvalFixture } from '../../fixtures/evalFixture'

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
    usage: { inputTokens: 100, outputTokens: 10 },
  }
}

function pipelineAnswering(json: unknown): FixturePipeline {
  const provider = createClientAgentProvider(new MockLlmClient([answer(json)]), 'mock-model', createLogger('silent'))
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

  describe('for a sanctions fixture', () => {
    it('goes to compliance with no proposal and no model call', async () => {
      const client = new MockLlmClient([])
      const provider = createClientAgentProvider(client, 'mock-model', createLogger('silent'))

      const run = await new FixturePipeline((fixture) => provider.session(fixture)).run(fixtureOf('a01'))

      expect({ outcome: run.outcome, calls: client.requests.length, usage: run.usage }).toStrictEqual({
        outcome: { route: CaseRoute.Compliance, proposal: null },
        calls: 0,
        usage: null,
      })
    })
  })
})
