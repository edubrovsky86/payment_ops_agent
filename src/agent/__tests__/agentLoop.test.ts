import { describe, expect, it } from 'vitest'

import { LlmResponseError } from '../llm'
import { FallbackCause } from '../llm'
import { LlmStopReason } from '../llmClient'
import { LlmCallOutcome } from '../llmCallLog'
import { AgentLoop, MAX_AGENT_STEPS, MAX_TOOL_CALLS_PER_RUN } from '../agentLoop'
import { MockLlmCallLog } from '../../testing/mocks/mockLlmCallLog'
import { MockLlmClient, mockTextResponse } from '../../testing/mocks/mockLlmClient'
import { escalateProposal } from '../llm'
import { buildRun, fixtureEvidence, proposalText, SILENT_LOGGER, TEST_MODEL, toolUseResponse } from './agentTestSupport'
import { FailSafeLlmCallLog } from '../failSafeLlmCallLog'
import type { LlmClient, LlmRequest, LlmResponse } from '../llmClient'

const evidence = fixtureEvidence('m01')
const RESEND = {
  action: 'resend_corrected',
  params: { creditorAccount: '[IBAN:message#1]' },
  confidence: 'high',
  reasoning: 'The customer gave a corrected IBAN.',
  evidenceRefs: ['customerMessages[0]'],
}
const SHORT_TIMEOUT_MS = 30

function loopWith(responses: readonly LlmResponse[]): { loop: AgentLoop; client: MockLlmClient; log: MockLlmCallLog } {
  const client = new MockLlmClient(responses)
  const log = new MockLlmCallLog()

  return { loop: new AgentLoop(client, log, TEST_MODEL), client, log }
}

describe('AgentLoop', () => {
  describe('when the model calls a tool and then answers', () => {
    it('runs the tool, returns the proposal and records both calls', async () => {
      const { loop, client, log } = loopWith([
        toolUseResponse('validate_iban', { iban: '[IBAN:message#1]' }),
        mockTextResponse(proposalText(RESEND)),
      ])

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({ proposal: RESEND, outcome: LlmCallOutcome.Proposal, model: TEST_MODEL, steps: 2 })

      const toolResult = client.requests[1]?.messages.at(-1)?.content[0]

      expect(toolResult).toMatchObject({ type: 'llmToolResult', toolUseId: 'use-validate_iban', isError: false })
      expect(log.entries.map((entry) => entry.outcome)).toStrictEqual([LlmCallOutcome.ToolUse, LlmCallOutcome.Proposal])

      expect(log.entries[0]).toMatchObject({
        caseId: evidence.caseId,
        model: TEST_MODEL,
        inputTokens: 100,
        outputTokens: 20,
        stopReason: LlmStopReason.ToolUse,
      })

      expect(log.entries[0]?.scrubbedInput).toHaveLength(1)
      expect(log.entries[1]?.scrubbedInput).toMatchObject([{ role: 'user', content: [{ type: 'llmToolResult' }] }])
    })
  })

  describe('when the model keeps calling tools', () => {
    it('stops at the step limit and escalates', async () => {
      const responses = Array.from({ length: MAX_AGENT_STEPS + 2 }, () => toolUseResponse('get_payment_events', {}))
      const { loop, client, log } = loopWith(responses)

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({ proposal: escalateProposal(FallbackCause.NotFinished), outcome: 'step_limit' })
      expect(client.requests).toHaveLength(MAX_AGENT_STEPS)
      expect(log.entries.at(-1)?.outcome).toBe(LlmCallOutcome.StepLimit)
    })

    it('tells the model on the last step to answer, and accepts its answer', async () => {
      const responses = [
        ...Array.from({ length: MAX_AGENT_STEPS - 1 }, () => toolUseResponse('get_payment_events', {})),
        mockTextResponse(proposalText(RESEND)),
      ]

      const { loop, client } = loopWith(responses)

      const result = await loop.run(buildRun(evidence))

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)

      const lastMessage = client.requests.at(-1)?.messages.at(-1)

      expect(lastMessage?.content.at(-1)).toMatchObject({ type: 'llmText', text: expect.stringContaining('last step') })

      expect(client.requests[0]?.messages.at(-1)?.content.at(-1)).not.toMatchObject({
        type: 'llmText',
        text: expect.stringContaining('last step'),
      })
    })

    it('answers tool calls past the per-run cap with an error and does not run them', async () => {
      const many = {
        ...toolUseResponse('get_payment_events', {}),
        content: Array.from({ length: MAX_TOOL_CALLS_PER_RUN + 1 }, (_, i) => ({
          type: 'llmToolUse' as const,
          id: `use-${i}`,
          name: 'get_payment_events',
          input: {},
        })),
      }

      const { loop, client } = loopWith([many, mockTextResponse(proposalText(RESEND))])

      await loop.run(buildRun(evidence))

      const results = client.requests[1]?.messages.at(-1)?.content ?? []

      expect(results.map((r) => r.type === 'llmToolResult' && r.isError)).toStrictEqual([
        ...Array(MAX_TOOL_CALLS_PER_RUN).fill(false),
        true,
      ])
    })

    it('escalates at once when no step is allowed', async () => {
      const { loop, client } = loopWith([])

      const result = await loop.run({ ...buildRun(evidence), limits: { maxSteps: 0, timeoutMs: 1_000 } })

      expect(result.outcome).toBe(LlmCallOutcome.StepLimit)
      expect(client.requests).toHaveLength(0)
    })
  })

  describe('when the model does not answer in time', () => {
    it('escalates with a timeout', async () => {
      const hangs: LlmClient = {
        complete: (request: LlmRequest) =>
          new Promise((_, reject) => {
            request.signal.addEventListener('abort', () =>
              reject(new Error('aborted', { cause: request.signal.reason })),
            )
          }),
      }

      const log = new MockLlmCallLog()

      const result = await new AgentLoop(hangs, log, TEST_MODEL).run({
        ...buildRun(evidence),
        limits: { maxSteps: MAX_AGENT_STEPS, timeoutMs: SHORT_TIMEOUT_MS },
      })

      expect(result).toMatchObject({
        proposal: escalateProposal(FallbackCause.Timeout),
        outcome: FallbackCause.Timeout,
      })

      expect(log.entries).toMatchObject([{ outcome: FallbackCause.Timeout, inputTokens: 0, model: TEST_MODEL }])
      expect(log.entries[0]).not.toHaveProperty('stopReason')
    })
  })

  describe('when a tool hangs', () => {
    it('gives up at the deadline and escalates with a timeout', async () => {
      const hanging = { readTransfer: () => new Promise<never>(() => undefined) }

      const { loop } = loopWith([
        toolUseResponse('check_chain_tx', { paymentId: evidence.payment.id }),
        mockTextResponse(proposalText(RESEND)),
      ])

      const result = await loop.run({
        ...buildRun(evidence, hanging),
        limits: { maxSteps: MAX_AGENT_STEPS, timeoutMs: SHORT_TIMEOUT_MS },
      })

      expect(result.outcome).toBe(FallbackCause.Timeout)
    })
  })

  describe('when the provider fails or refuses', () => {
    it('escalates with call_failed and keeps the error', async () => {
      const refusal = new LlmResponseError('The model refused')
      const failing: LlmClient = { complete: () => Promise.reject(refusal) }

      const result = await new AgentLoop(failing, new MockLlmCallLog(), TEST_MODEL).run(buildRun(evidence))

      expect(result).toMatchObject({ outcome: FallbackCause.CallFailed, cause: refusal })
      expect(result.proposal.action).toBe('escalate')
    })
  })

  describe('when the final answer is unusable', () => {
    it.each([
      ['not JSON', 'I think we should resend.', FallbackCause.InvalidJson],
      ['fenced JSON', `\`\`\`json\n${proposalText(RESEND)}\n\`\`\``, FallbackCause.InvalidJson],
      [
        'JSON of the wrong shape',
        proposalText({ action: 'post_to_ledger', params: {} }),
        FallbackCause.InvalidProposal,
      ],
      [
        'a resend that changes the amount',
        proposalText({ ...RESEND, params: { creditorAccount: '[IBAN:message#1]', amount: '1' } }),
        FallbackCause.InvalidProposal,
      ],
      ['an empty answer', '', FallbackCause.NoText],
    ])('escalates on %s', async (_, text, cause) => {
      const { loop, log } = loopWith([mockTextResponse(text)])

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({ proposal: escalateProposal(cause), outcome: cause })
      expect(log.entries.map((entry) => entry.outcome)).toStrictEqual([cause])
    })

    it('escalates when the model is cut off by the output limit', async () => {
      const cutOff: LlmResponse = { ...mockTextResponse('{"action":'), stopReason: LlmStopReason.MaxTokens }

      const result = await loopWith([cutOff]).loop.run(buildRun(evidence))

      expect(result.outcome).toBe(FallbackCause.NotFinished)
    })
  })

  describe('when a tool call is wrong', () => {
    it.each([
      ['an unknown tool', toolUseResponse('post_ledger_entry', { amount: '1' })],
      ['input of the wrong shape', toolUseResponse('compare_names', { nameA: 1 })],
      ['an extra input field', toolUseResponse('get_payment_events', { caseId: 'x' })],
      ['a raw IBAN instead of a token', toolUseResponse('validate_iban', { iban: 'DE02120300000000202051' })],
      ['a token of another case', toolUseResponse('validate_iban', { iban: '[IBAN:message#9]' })],
      ['a payment of another case', toolUseResponse('check_chain_tx', { paymentId: 'pay_other' })],
    ])('sends %s back as an error result and goes on', async (_, call) => {
      const { loop, client } = loopWith([call, mockTextResponse(proposalText(RESEND))])

      const result = await loop.run(buildRun(evidence))

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)

      const toolResult = client.requests[1]?.messages.at(-1)?.content[0]

      expect(toolResult).toMatchObject({ type: 'llmToolResult', isError: true })
      expect(JSON.stringify(toolResult)).not.toContain('DE02120300000000202051')
    })

    it('reports a failing tool without its error text', async () => {
      const chain = { readTransfer: () => Promise.reject(new Error('connection to 10.0.0.1 refused')) }

      const { loop, client } = loopWith([
        toolUseResponse('check_chain_tx', { paymentId: evidence.payment.id }),
        mockTextResponse(proposalText(RESEND)),
      ])

      await loop.run(buildRun(evidence, chain))

      const toolResult = client.requests[1]?.messages.at(-1)?.content[0]

      expect(toolResult).toMatchObject({ isError: true, content: 'The tool failed. Continue without it or escalate.' })
    })
  })

  describe('when the call log fails', () => {
    it('keeps going when the log is wrapped in a fail-safe', async () => {
      const inner = new MockLlmCallLog()

      inner.failWith = new Error('database down')

      const client = new MockLlmClient([mockTextResponse(proposalText(RESEND))])

      const result = await new AgentLoop(client, new FailSafeLlmCallLog(inner, SILENT_LOGGER), TEST_MODEL).run(
        buildRun(evidence),
      )

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)
    })
  })
})
