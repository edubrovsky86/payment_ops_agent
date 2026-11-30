import { describe, expect, it } from 'vitest'

import { buildProposal, editableActions, initialFormValues, type ProposalFormValues } from '../proposalForm'
import { buildCaseDetail } from './caseDetailData'

const BLANK: ProposalFormValues = {
  action: 'return_to_sender',
  confidence: 'high',
  reasoning: 'The account is closed',
  creditorName: '',
  creditorAccount: '',
  network: '',
  message: '',
}

describe('editableActions', () => {
  it('leaves out resend and escalate for a compliance case', () => {
    expect([editableActions('compliance'), editableActions('agent')]).toStrictEqual([
      ['return_to_sender', 'request_info'],
      ['resend_corrected', 'return_to_sender', 'request_info'],
    ])
  })
})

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

describe('initialFormValues', () => {
  it('starts from the open proposal', () => {
    const detail = buildCaseDetail({
      route: 'agent',
      proposal: {
        action: 'resend_corrected',
        params: { creditorName: 'J. Smith' },
        confidence: 'medium',
        reasoning: 'Spelling variant',
        evidenceRefs: [],
      },
    })
    expect(initialFormValues(detail.proposal, 'agent')).toStrictEqual({
      ...BLANK,
      action: 'resend_corrected',
      confidence: 'medium',
      reasoning: 'Spelling variant',
      creditorName: 'J. Smith',
    })
  })

  it('starts empty for an escalated case, with the first allowed action', () => {
    expect(initialFormValues(null, 'compliance')).toStrictEqual({ ...BLANK, reasoning: '' })
  })
})
