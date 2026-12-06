import { describe, expect, it } from 'vitest'

import { mockTextResponse } from '../../../testing/mocks/mock-text-response'
import { LlmContentBlockType, LlmStopReason } from '../llm-client.types'
import { Confidence } from '../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { escalateProposal, FallbackCause, parseProposal } from '../proposal-parser/proposal-parser'
import { SUBMIT_PROPOSAL_TOOL } from '../proposal-parser/submit-proposal-tool'
import { proposalResponse } from '../../__tests__/agent-test-support'

const VALID = {
  action: FixAction.RequestInfo,
  params: { message: 'Please confirm the IBAN' },
  confidence: Confidence.Medium,
  reasoning: 'Creditor IBAN is missing a digit',
  evidenceRefs: ['payment'],
}

describe('parseProposal', () => {
  describe('when the model submits a valid proposal', () => {
    it('returns the proposal', () => {
      const response = proposalResponse(VALID)

      expect(parseProposal(response)).toStrictEqual({ type: 'proposalParsed', proposal: VALID, response })
    })

    it('ignores the text and thinking around the call', () => {
      const response = proposalResponse(VALID, [
        { type: LlmContentBlockType.LlmThinking, thinking: '', signature: 'sig' },
        { type: LlmContentBlockType.LlmText, text: 'Here is my proposal: {"action": "escalate"}' },
      ])

      expect(parseProposal(response)).toMatchObject({ type: 'proposalParsed', proposal: VALID })
    })
  })

  describe.each([
    ['an unknown action', { ...VALID, action: 'refund_everything' }],
    ['extra params', { ...VALID, params: { message: 'x', amount: '1' } }],
    ['params of another action', { ...VALID, params: { reason: 'x' } }],
    ['a resend that corrects nothing', { ...VALID, action: FixAction.ResendCorrected, params: {} }],
    ['an over-long message', { ...VALID, params: { message: 'x'.repeat(1_001) } }],
    ['a string', JSON.stringify(VALID)],
  ])('when the submitted input is %s', (_name, input) => {
    it('falls back to escalate with invalid_proposal and keeps the Zod error', () => {
      const result = parseProposal(proposalResponse(input))

      expect(result).toMatchObject({
        type: 'proposalFallback',
        proposal: escalateProposal(FallbackCause.InvalidProposal),
        reason: FallbackCause.InvalidProposal,
      })
      expect(result.type === 'proposalFallback' && result.cause).toBeInstanceOf(Error)
    })
  })

  describe('when the model answers in text without calling submit_proposal', () => {
    it('falls back with no_proposal, even when the text is a valid proposal', () => {
      const response = mockTextResponse(JSON.stringify(VALID))

      expect(parseProposal(response)).toStrictEqual({
        type: 'proposalFallback',
        proposal: escalateProposal(FallbackCause.NoProposal),
        reason: FallbackCause.NoProposal,
        response,
        usage: response.usage,
      })
    })
  })

  describe('when the model was cut off by the output limit', () => {
    it('falls back with not_finished, even when the response holds a call', () => {
      const response = { ...proposalResponse(VALID), stopReason: LlmStopReason.MaxTokens }

      expect(parseProposal(response)).toMatchObject({
        type: 'proposalFallback',
        reason: FallbackCause.NotFinished,
      })
    })
  })
})

describe('SUBMIT_PROPOSAL_TOOL', () => {
  it('is strict and offers every action and confidence', () => {
    expect(SUBMIT_PROPOSAL_TOOL).toMatchObject({
      name: 'submit_proposal',
      strict: true,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { enum: Object.values(FixAction) },
          confidence: { enum: Object.values(Confidence) },
        },
      },
    })
  })

  it('uses no keyword that strict tools reject, and closes every object', () => {
    const objects: Record<string, unknown>[] = []
    const keys: string[] = []

    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (typeof node !== 'object' || node === null) return

      const record = node as Record<string, unknown>

      keys.push(...Object.keys(record))
      if (record['type'] === 'object') objects.push(record)
      Object.values(record).forEach(walk)
    }

    walk(SUBMIT_PROPOSAL_TOOL.inputSchema)

    expect(keys.filter((key) => /^(min|max)|multipleOf|oneOf|pattern/.test(key))).toStrictEqual([])
    expect(objects.every((object) => object['additionalProperties'] === false)).toBe(true)
    expect(objects.length).toBeGreaterThan(1)
  })
})
