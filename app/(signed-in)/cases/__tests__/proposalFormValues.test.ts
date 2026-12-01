import { describe, expect, it } from 'vitest'

import { editableActions, initialFormValues } from '../proposalFormValues'
import { buildCaseDetail } from '../components/caseDetailData'
import { BLANK } from './proposalFormData'

describe('editableActions', () => {
  it('offers only request information for a compliance case, whose funds stay held', () => {
    expect([editableActions('compliance'), editableActions('agent')]).toStrictEqual([
      ['request_info'],
      ['resend_corrected', 'return_to_sender', 'request_info'],
    ])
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
    expect([initialFormValues(null, 'compliance'), initialFormValues(null, 'agent')]).toStrictEqual([
      { ...BLANK, action: 'request_info', reasoning: '' },
      { ...BLANK, action: 'resend_corrected', reasoning: '' },
    ])
  })
})
