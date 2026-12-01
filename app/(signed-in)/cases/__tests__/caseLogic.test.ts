import { describe, expect, it } from 'vitest'

import { parseCaseFilters } from '../caseFilters'
import { IDLE_CASE_CHANGE, caseChangeReducer } from '../caseChangeState'
import { countApprovals, getReviewAvailability } from '../reviewAvailability'
import { buildCaseDetail } from '../components/caseDetailData'
import { proposalIdSchema } from '../../../../contract/ids/entityIds'

import type { CaseDetail, ProposalView } from '../../../../contract/api'

/** The signed-in reviewer in these tests; the fixture's proposal comes from the rules. */
const VIEWER = 'Ana'

describe('parseCaseFilters', () => {
  it('keeps valid filters and ignores empty ones', () => {
    expect(parseCaseFilters({ status: 'needs_review', rail: '', route: undefined })).toEqual({ status: 'needs_review' })
  })

  it('takes the first value of a repeated parameter', () => {
    expect(parseCaseFilters({ rail: ['sepa', 'stablecoin'] })).toEqual({ rail: 'sepa' })
  })

  it('drops all filters when one is invalid', () => {
    expect(parseCaseFilters({ status: 'bogus', rail: 'sepa' })).toEqual({})
  })
})

describe('getReviewAvailability', () => {
  it('allows approving when the policy allows it', () => {
    expect(getReviewAvailability(buildCaseDetail(), VIEWER)).toEqual({
      type: 'reviewable',
      approveBlockedReason: null,
      ownProposal: false,
    })
  })

  it('blocks approving with the policy reason', () => {
    const detail = buildCaseDetail({ policy: { type: 'policyBlocked', reason: 'Amount is above the return limit' } })

    expect(getReviewAvailability(detail, VIEWER)).toEqual({
      type: 'reviewable',
      approveBlockedReason: 'Amount is above the return limit',
      ownProposal: false,
    })
  })

  it('offers nothing without an open proposal', () => {
    expect(getReviewAvailability(buildCaseDetail({ proposal: null, status: 'escalated' }), VIEWER)).toEqual({
      type: 'noOpenProposal',
    })

    expect(getReviewAvailability(buildCaseDetail({ proposalStatus: 'superseded' }), VIEWER)).toEqual({
      type: 'noOpenProposal',
    })
  })

  it('blocks approving their own proposal, the name compared as the gateway compares it, and lets them withdraw it', () => {
    const detail = withProposal({ source: 'human', author: ' ana ' })

    expect(getReviewAvailability(detail, 'Ana')).toEqual({
      type: 'reviewable',
      approveBlockedReason: 'You proposed this, so another reviewer must approve it',
      ownProposal: true,
    })
  })

  it("does not treat a rules or agent proposal as the viewer's own", () => {
    expect(getReviewAvailability(withProposal({ source: 'rules', author: 'rules' }), 'rules')).toMatchObject({
      approveBlockedReason: null,
      ownProposal: false,
    })
  })

  it('blocks a second approval by the same reviewer, but not after their rejection', () => {
    const approvedByAna = withProposal({ approvals: [approval('approve', 'Ana')] })
    const rejectedByAna = withProposal({ approvals: [approval('reject', 'Ana')] })

    expect(getReviewAvailability(approvedByAna, 'ana')).toMatchObject({
      approveBlockedReason: 'You have approved this already; the next approval must come from another reviewer',
    })
    expect(getReviewAvailability(approvedByAna, 'Ben')).toMatchObject({ approveBlockedReason: null })
    expect(getReviewAvailability(rejectedByAna, 'Ana')).toMatchObject({ approveBlockedReason: null })
  })
})

/** A case whose open proposal has these fields changed. */
function withProposal(changes: Partial<ProposalView>): CaseDetail {
  const detail = buildCaseDetail()

  return { ...detail, proposal: { ...detail.proposal!, ...changes } }
}

function approval(decision: 'approve' | 'reject', reviewer: string): ProposalView['approvals'][number] {
  return { reviewer, decision, note: null, at: '2026-12-01T10:00:00.000Z' }
}

describe('countApprovals', () => {
  it('counts approvals only', () => {
    const approvals: ProposalView['approvals'] = [
      { reviewer: 'Ana', decision: 'approve', note: null, at: '2026-03-02T10:05:00.000Z' },
      { reviewer: 'Ben', decision: 'reject', note: 'no', at: '2026-03-02T10:06:00.000Z' },
    ]

    expect(countApprovals(buildCaseDetail({ approvals, approvalsRequired: 2 }).proposal!)).toBe(1)
  })
})

describe('caseChangeReducer', () => {
  const A = proposalIdSchema.parse('prop-a')
  const B = proposalIdSchema.parse('prop-b')

  it('moves from idle to decided and then stays decided for the same proposal', () => {
    const detail = buildCaseDetail()
    const decided = caseChangeReducer(IDLE_CASE_CHANGE, { type: 'succeeded', subject: A, detail })

    expect(decided).toStrictEqual({ type: 'decided', subject: A, detail })
    expect(caseChangeReducer(decided, { type: 'failed', subject: A, message: 'late', proposalChanged: false })).toBe(
      decided,
    )
  })

  it('takes the outcome of a decision on another proposal after a decided one', () => {
    const detail = buildCaseDetail()
    const decided = caseChangeReducer(IDLE_CASE_CHANGE, { type: 'succeeded', subject: A, detail })

    expect(caseChangeReducer(decided, { type: 'succeeded', subject: B, detail })).toStrictEqual({
      type: 'decided',
      subject: B,
      detail,
    })
  })

  it('records a failure with its proposal and allows a new attempt', () => {
    const failed = caseChangeReducer(IDLE_CASE_CHANGE, {
      type: 'failed',
      subject: A,
      message: 'nope',
      proposalChanged: true,
    })
    const detail = buildCaseDetail()

    expect(failed).toStrictEqual({ type: 'failed', subject: A, message: 'nope', proposalChanged: true })
    expect(caseChangeReducer(failed, { type: 'succeeded', subject: null, detail })).toStrictEqual({
      type: 'decided',
      subject: null,
      detail,
    })
  })
})
