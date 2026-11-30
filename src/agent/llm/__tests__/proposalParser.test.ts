import { describe, expect, it } from 'vitest'

import { MockLlmClient, mockTextResponse } from '../../../testing/mocks'
import { LlmStopReason } from '../../llmClient'
import { Confidence } from '../../../../contract/gateway/confidence'
import { FixAction } from '../../../../contract/cases/fixAction'
import { FallbackCause } from '../fallbackCause'
import { escalateProposal, parseProposal, requestProposal } from '../proposalParser'

const VALID = {
  action: FixAction.RequestInfo,
  params: { message: 'Please confirm the IBAN' },
  confidence: Confidence.Medium,
  reasoning: 'Creditor IBAN is missing a digit',
  evidenceRefs: ['payment'],
}
const REQUEST = { promptVersion: 'v1', system: 'sys', messages: [], tools: [] }
const TIMEOUT_MS = 1_000

describe('parseProposal', () => {
  describe('when the text is a valid proposal', () => {
    it('returns the proposal', () => {
      const response = mockTextResponse(JSON.stringify(VALID))
      expect(parseProposal(response)).toStrictEqual({ type: 'proposalParsed', proposal: VALID, response })
    })
  })

  describe.each([
    ['not JSON', 'I think we should refund', FallbackCause.InvalidJson],
    ['fenced JSON', `\`\`\`json\n${JSON.stringify(VALID)}\n\`\`\``, FallbackCause.InvalidJson],
    ['an unknown action', JSON.stringify({ ...VALID, action: 'refund_everything' }), FallbackCause.InvalidProposal],
    [
      'extra params',
      JSON.stringify({ ...VALID, params: { message: 'x', amount: '1' } }),
      FallbackCause.InvalidProposal,
    ],
    ['JSON with extra text', `Here you go: ${JSON.stringify(VALID)}`, FallbackCause.InvalidJson],
    ['empty', '  ', FallbackCause.NoText],
  ])('when the text is %s', (_name, text, cause) => {
    it('falls back to escalate', () => {
      const result = parseProposal(mockTextResponse(text))

      expect(result.type === 'proposalFallback' && result.reason).toBe(cause)
      expect(result.proposal).toStrictEqual(escalateProposal(cause))
    })
  })
})

describe('parseProposal stop reasons', () => {
  it.each([LlmStopReason.MaxTokens, LlmStopReason.ToolUse])(
    'escalates when the model stopped with %s',
    (stopReason) => {
      const response = { ...mockTextResponse(JSON.stringify(VALID)), stopReason }

      expect(parseProposal(response)).toStrictEqual({
        type: 'proposalFallback',
        proposal: escalateProposal(FallbackCause.NotFinished),
        reason: FallbackCause.NotFinished,
        response,
        usage: response.usage,
      })
    },
  )
})

describe('requestProposal', () => {
  describe('when the model answers', () => {
    it('returns the proposal and passes a signal', async () => {
      const client = new MockLlmClient([mockTextResponse(JSON.stringify(VALID))])
      const result = await requestProposal(client, REQUEST, TIMEOUT_MS)

      expect(result.proposal).toStrictEqual(VALID)
      expect(client.requests[0]?.signal).toBeInstanceOf(AbortSignal)
    })
  })

  describe('when the call fails', () => {
    it('escalates', async () => {
      const result = await requestProposal(new MockLlmClient([]), REQUEST, TIMEOUT_MS)

      expect(result).toMatchObject({
        type: 'proposalFallback',
        proposal: escalateProposal(FallbackCause.CallFailed),
        reason: FallbackCause.CallFailed,
      })

      expect(result.type === 'proposalFallback' && result.cause).toBeInstanceOf(Error)
    })
  })

  describe('when the deadline passes', () => {
    it('escalates with the timeout cause', async () => {
      const slow = {
        complete: (request: { readonly signal: AbortSignal }): Promise<never> =>
          new Promise((_resolve, reject) => {
            request.signal.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      }

      const result = await requestProposal(slow, REQUEST, 10)

      expect(result.type === 'proposalFallback' && result.reason).toBe(FallbackCause.Timeout)
    })
  })
})
