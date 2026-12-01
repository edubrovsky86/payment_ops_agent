import { describe, expect, it } from 'vitest'

import { buildProposal } from '../buildProposal'
import { BLANK } from './proposalFormData'

describe('buildProposal', () => {
  it('builds a return to sender with no params and no evidence references', () => {
    expect(buildProposal(BLANK)).toStrictEqual({
      type: 'validProposal',
      proposal: {
        action: 'return_to_sender',
        params: {},
        confidence: 'high',
        reasoning: 'The account is closed',
        evidenceRefs: [],
      },
    })
  })

  it('sends only the corrected details of a resend', () => {
    const result = buildProposal({ ...BLANK, action: 'resend_corrected', creditorName: ' J. Smith ', network: '' })

    expect(result).toMatchObject({ type: 'validProposal', proposal: { params: { creditorName: 'J. Smith' } } })
  })

  it.each([
    [{ reasoning: '  ' }, 'Say why this fix is right.'],
    [{ action: 'resend_corrected' as const }, 'Correct at least one detail: the name, the account or the network.'],
    [{ action: 'request_info' as const }, 'Write the message to the customer.'],
  ])('refuses an incomplete form %#', (patch, message) => {
    expect(buildProposal({ ...BLANK, ...patch })).toStrictEqual({ type: 'invalidProposal', message })
  })
})
