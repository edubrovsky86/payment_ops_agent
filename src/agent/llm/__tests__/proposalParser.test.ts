import { describe, expect, it } from 'vitest'

import { mockTextResponse } from '../../../testing/mocks'
import { LlmStopReason } from '../../llmClient'
import { Confidence } from '../../../../contract/gateway/proposal'
import { FixAction } from '../../../../contract/cases/caseEnums'
import { escalateProposal, FallbackCause, parseProposal } from '../proposalParser'

const VALID = {
  action: FixAction.RequestInfo,
  params: { message: 'Please confirm the IBAN' },
  confidence: Confidence.Medium,
  reasoning: 'Creditor IBAN is missing a digit',
  evidenceRefs: ['payment'],
}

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
