import { describe, expect, it } from 'vitest'

import { LlmResponseError } from '../llm/anthropic-llm-client.errors'
import { escalateProposal, FallbackCause } from '../llm/proposal-parser/proposal-parser'
import { LlmContentBlockType, LlmRole, LlmStopReason } from '../llm/llm-client.types'
import { FailSafeLlmCallLog, LlmCallOutcome } from '../llm/llm-call-log'
import { AgentLoop, MAX_AGENT_STEPS, MAX_TOOL_CALLS_PER_RUN } from '../agent-loop/agent-loop'
import { MockLlmCallLog } from '../../testing/mocks/mock-llm-call-log'
import { MockLlmClient } from '../../testing/mocks/mock-llm-client'
import { mockTextResponse } from '../../testing/mocks/mock-text-response'
import {
  buildRun,
  fixtureEvidence,
  proposalResponse,
  SILENT_LOGGER,
  TEST_MODEL,
  toolUseResponse,
} from './agent-test-support'
import type { LlmClient, LlmRequest, LlmResponse } from '../llm/llm-client.types'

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
        proposalResponse(RESEND),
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
        cacheReadInputTokens: 900,
        cacheWriteInputTokens: 60,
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
        proposalResponse(RESEND),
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

      const { loop, client } = loopWith([many, proposalResponse(RESEND)])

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

      expect(log.entries).toMatchObject([
        { outcome: FallbackCause.Timeout, inputTokens: 0, cacheReadInputTokens: 0, model: TEST_MODEL },
      ])
      expect(log.entries[0]).not.toHaveProperty('stopReason')
    })
  })

  describe('when a tool hangs', () => {
    it('gives up at the deadline and escalates with a timeout', async () => {
      const hanging = {
        readTransfer: () => new Promise<never>(() => undefined),
        networksOf: () => Promise.resolve([]),
      }

      const { loop } = loopWith([
        toolUseResponse('check_chain_tx', { paymentId: evidence.payment.id }),
        proposalResponse(RESEND),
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

  describe('when the model thinks before a tool call', () => {
    it('sends the thinking blocks back unchanged on the next step', async () => {
      const thinking = { type: LlmContentBlockType.LlmThinking, thinking: '', signature: 'sig-1' } as const
      const redacted = { type: LlmContentBlockType.LlmRedactedThinking, data: 'opaque' } as const
      const toolStep: LlmResponse = {
        ...toolUseResponse('validate_iban', { iban: '[IBAN:message#1]' }),
        content: [
          thinking,
          redacted,
          { type: LlmContentBlockType.LlmText, text: 'Checking the IBAN.' },
          {
            type: LlmContentBlockType.LlmToolUse,
            id: 'use-1',
            name: 'validate_iban',
            input: { iban: '[IBAN:message#1]' },
          },
        ],
      }

      const { loop, client, log } = loopWith([toolStep, proposalResponse(RESEND)])

      const result = await loop.run(buildRun(evidence))

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)
      expect(client.requests[1]?.messages.slice(1)).toStrictEqual([
        { role: LlmRole.Assistant, content: toolStep.content },
        {
          role: LlmRole.User,
          content: [expect.objectContaining({ type: LlmContentBlockType.LlmToolResult, toolUseId: 'use-1' })],
        },
      ])
      expect(log.entries[0]?.scrubbedOutput).toStrictEqual(toolStep.content)
    })
  })

  describe('when the model writes text before submit_proposal', () => {
    it('ignores the text and returns the submitted proposal', async () => {
      const { loop } = loopWith([
        proposalResponse(RESEND, [{ type: LlmContentBlockType.LlmText, text: 'I have enough evidence. Submitting.' }]),
      ])

      expect(await loop.run(buildRun(evidence))).toMatchObject({ proposal: RESEND, outcome: LlmCallOutcome.Proposal })
    })
  })

  describe('every request', () => {
    it('offers submit_proposal as a strict tool after the case tools', async () => {
      const { loop, client } = loopWith([proposalResponse(RESEND)])

      await loop.run(buildRun(evidence))

      expect(client.requests[0]?.tools.at(-1)).toMatchObject({ name: 'submit_proposal', strict: true })
    })
  })

  describe('when the model answers in text without submit_proposal', () => {
    it('reminds it to submit, keeping its turn, and accepts the proposal it then submits', async () => {
      const textAnswer = mockTextResponse(JSON.stringify(RESEND))
      const { loop, client, log } = loopWith([textAnswer, proposalResponse(RESEND)])

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({ proposal: RESEND, outcome: LlmCallOutcome.Proposal, steps: 2 })
      expect(client.requests[1]?.messages.slice(1)).toStrictEqual([
        { role: LlmRole.Assistant, content: textAnswer.content },
        {
          role: LlmRole.User,
          content: [{ type: LlmContentBlockType.LlmText, text: expect.stringContaining('submit_proposal') }],
        },
      ])
      expect(log.entries.map((entry) => entry.outcome)).toStrictEqual([
        LlmCallOutcome.Reminded,
        LlmCallOutcome.Proposal,
      ])
    })

    it('does not send an empty turn back', async () => {
      const empty: LlmResponse = { ...mockTextResponse(''), content: [] }
      const { loop, client } = loopWith([empty, proposalResponse(RESEND)])

      await loop.run(buildRun(evidence))

      expect(client.requests[1]?.messages.map((message) => message.role)).toStrictEqual([LlmRole.User, LlmRole.User])
    })

    it('escalates with no_proposal when it does so on its last step', async () => {
      const { loop, log } = loopWith([mockTextResponse(JSON.stringify(RESEND))])

      const result = await loop.run({ ...buildRun(evidence), limits: { maxSteps: 1, timeoutMs: 1_000 } })

      expect(result).toMatchObject({
        proposal: escalateProposal(FallbackCause.NoProposal),
        outcome: FallbackCause.NoProposal,
      })
      expect(log.entries.map((entry) => entry.outcome)).toStrictEqual([FallbackCause.NoProposal])
    })
  })

  describe('when the submitted proposal is invalid', () => {
    it.each([
      ['an unknown action', { action: 'post_to_ledger', params: {} }],
      ['a resend that changes the amount', { ...RESEND, params: { creditorAccount: '[IBAN:message#1]', amount: '1' } }],
    ])('escalates on %s and keeps the validation error', async (_, input) => {
      const { loop, log } = loopWith([proposalResponse(input)])

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({
        proposal: escalateProposal(FallbackCause.InvalidProposal),
        outcome: FallbackCause.InvalidProposal,
        steps: 1,
      })
      expect(result.cause).toBeInstanceOf(Error)
      expect(log.entries.map((entry) => entry.outcome)).toStrictEqual([FallbackCause.InvalidProposal])
    })
  })

  describe('when the model is cut off by the output limit', () => {
    it('escalates without running tools or trusting a partial call', async () => {
      const cutOff: LlmResponse = {
        ...proposalResponse({ action: 'resend_corrected' }),
        stopReason: LlmStopReason.MaxTokens,
      }
      const { loop, client, log } = loopWith([cutOff, proposalResponse(RESEND)])

      const result = await loop.run(buildRun(evidence))

      expect(result).toMatchObject({
        proposal: escalateProposal(FallbackCause.NotFinished),
        outcome: FallbackCause.NotFinished,
      })
      expect(client.requests).toHaveLength(1)
      expect(log.entries).toMatchObject([{ outcome: FallbackCause.NotFinished, stopReason: LlmStopReason.MaxTokens }])
    })

    it('escalates when a tool step is cut off too', async () => {
      const cutOff: LlmResponse = { ...toolUseResponse('get_payment_events', {}), stopReason: LlmStopReason.MaxTokens }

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
      const { loop, client } = loopWith([call, proposalResponse(RESEND)])

      const result = await loop.run(buildRun(evidence))

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)

      const toolResult = client.requests[1]?.messages.at(-1)?.content[0]

      expect(toolResult).toMatchObject({ type: 'llmToolResult', isError: true })
      expect(JSON.stringify(toolResult)).not.toContain('DE02120300000000202051')
    })

    it('reports a failing tool without its error text', async () => {
      const chain = {
        readTransfer: () => Promise.reject(new Error('connection to 10.0.0.1 refused')),
        networksOf: () => Promise.resolve([]),
      }

      const { loop, client } = loopWith([
        toolUseResponse('check_chain_tx', { paymentId: evidence.payment.id }),
        proposalResponse(RESEND),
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

      const client = new MockLlmClient([proposalResponse(RESEND)])

      const result = await new AgentLoop(client, new FailSafeLlmCallLog(inner, SILENT_LOGGER), TEST_MODEL).run(
        buildRun(evidence),
      )

      expect(result.outcome).toBe(LlmCallOutcome.Proposal)
    })
  })
})
