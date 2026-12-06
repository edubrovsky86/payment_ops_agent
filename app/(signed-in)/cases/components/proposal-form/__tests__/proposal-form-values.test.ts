import { describe, expect, it } from 'vitest'

import { ComplianceHint, complianceHint } from '../proposal-form-values/compliance-hint'
import { editableActions } from '../proposal-form-values/editable-actions'
import { initialFormValues } from '../proposal-form-values/proposal-form-values'
import { buildCaseDetail } from '../../detail/case-detail-data'
import { BLANK } from './proposal-form-data'

describe('editableActions', () => {
  it('keeps the allowed actions a reviewer can edit, in display order', () => {
    expect([
      editableActions(['request_info', 'return_to_sender', 'resend_corrected', 'escalate']),
      editableActions(['return_to_sender', 'request_info']),
      editableActions(['return_to_sender']),
    ]).toStrictEqual([
      ['resend_corrected', 'return_to_sender', 'request_info'],
      ['return_to_sender', 'request_info'],
      ['return_to_sender'],
    ])
  })
})

describe('complianceHint', () => {
  it('tells a sanctions hold from a regulatory case, and says nothing off compliance', () => {
    expect([
      complianceHint('compliance', ['return_to_sender']),
      complianceHint('compliance', ['return_to_sender', 'request_info']),
      complianceHint('agent', ['return_to_sender']),
    ]).toStrictEqual([ComplianceHint.SanctionsHold, ComplianceHint.Regulatory, undefined])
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

    expect(initialFormValues(detail.proposal, detail.reviewerActions)).toStrictEqual({
      ...BLANK,
      action: 'resend_corrected',
      confidence: 'medium',
      reasoning: 'Spelling variant',
      creditorName: 'J. Smith',
    })
  })

  it('starts with nothing chosen for an escalated case, so the reviewer picks the fix and how sure they are', () => {
    expect(initialFormValues(null, ['request_info', 'resend_corrected'])).toStrictEqual({
      ...BLANK,
      action: null,
      confidence: null,
      reasoning: '',
    })
  })

  it('starts empty when the open proposal is no longer allowed on the case', () => {
    const detail = buildCaseDetail({
      route: 'compliance',
      proposal: {
        action: 'request_info',
        params: { message: 'Hi' },
        confidence: 'high',
        reasoning: 'r',
        evidenceRefs: [],
      },
    })

    expect(initialFormValues(detail.proposal, ['return_to_sender'])).toStrictEqual({
      ...BLANK,
      action: null,
      confidence: null,
      reasoning: '',
    })
  })
})
