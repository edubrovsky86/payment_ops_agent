import { describe, expect, it } from 'vitest'

import { buildProposal } from '../build-proposal'
import { BLANK } from './proposal-form-data'

describe('buildProposal', () => {
  it('builds a return to sender with no params and no evidence references', () => {
    expect(buildProposal(BLANK, 'stablecoin')).toStrictEqual({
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
    const result = buildProposal(
      { ...BLANK, action: 'resend_corrected', creditorName: ' J. Smith ', network: '' },
      'stablecoin',
    )

    expect(result).toMatchObject({ type: 'validProposal', proposal: { params: { creditorName: 'J. Smith' } } })
  })

  it.each([
    [{ reasoning: '  ' }, 'Say why this fix is right.'],
    [{ action: 'resend_corrected' as const }, 'Correct at least one detail: the name, the account or the network.'],
    [{ action: 'request_info' as const }, 'Write the message to the customer.'],
    [{ action: null }, 'Choose a fix.'],
    [{ confidence: null }, 'Say how sure you are.'],
  ])('refuses an incomplete form %#', (patch, message) => {
    expect(buildProposal({ ...BLANK, ...patch }, 'stablecoin')).toStrictEqual({ type: 'invalidProposal', message })
  })
})

describe('buildProposal on a SEPA payment', () => {
  it('never sends a network, so a resend with only a network carried over is refused', () => {
    expect(buildProposal({ ...BLANK, action: 'resend_corrected', network: 'base' }, 'sepa')).toStrictEqual({
      type: 'invalidProposal',
      message: 'Correct at least one detail: the name or the account.',
    })
  })
})
