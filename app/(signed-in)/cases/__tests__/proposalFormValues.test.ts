import { describe, expect, it } from 'vitest'

import { editableActions, initialFormValues } from '../proposalFormValues'
import { buildCaseDetail } from '../components/caseDetailData'
import { BLANK } from './proposalFormData'

describe('editableActions', () => {
  it('leaves out resend and escalate for a compliance case', () => {
    expect([editableActions('compliance'), editableActions('agent')]).toStrictEqual([
      ['return_to_sender', 'request_info'],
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
    expect(initialFormValues(null, 'compliance')).toStrictEqual({ ...BLANK, reasoning: '' })
  })
})
