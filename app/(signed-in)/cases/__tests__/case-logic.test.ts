import { describe, expect, it } from 'vitest'

import { caseHref, nextCase, parseCaseFilters, queueHref } from '../case-filters'
import { lastPage, pageRange } from '../../../components/lists/search-filters'
import { IDLE_CASE_CHANGE, caseChangeReducer } from '../components/case-change-state'
import { getReviewAvailability } from '../components/detail/review-availability/get-review-availability'
import { buildCaseDetail } from '../components/detail/case-detail-data'
import { caseIdSchema, proposalIdSchema } from '../../../../contract/ids/entity-ids.types'

import type { CaseDetail, ProposalView } from '../../../../contract/api/case-detail-api.types'

/** The signed-in reviewer in these tests; the fixture's proposal comes from the rules. */
const VIEWER = 'Ana'

describe('parseCaseFilters', () => {
  it('keeps valid filters, ignores empty ones, and opens on the cases that need review', () => {
    expect(parseCaseFilters({ rail: '', route: undefined })).toEqual({ status: 'needs_review' })
    expect(parseCaseFilters({ status: 'closed', page: '2' })).toEqual({ status: 'closed', page: 2 })
  })

  it('takes the first value of a repeated parameter', () => {
    expect(parseCaseFilters({ rail: ['sepa', 'stablecoin'] })).toEqual({ rail: 'sepa', status: 'needs_review' })
  })

  it('drops all filters when one is invalid', () => {
    expect(parseCaseFilters({ status: 'bogus', rail: 'sepa' })).toEqual({ status: 'needs_review' })
    expect(parseCaseFilters({ page: '0' })).toEqual({ status: 'needs_review' })
  })
})

describe('queue links and paging', () => {
  it('goes back to page 1 when a filter changes, and keeps the filters when the page changes', () => {
    const filters = { status: 'needs_review', rail: 'sepa', page: 3 } as const

    expect(queueHref(filters, { status: 'closed' })).toBe('/cases?status=closed&rail=sepa')
    expect(queueHref(filters, { page: 4 })).toBe('/cases?status=needs_review&rail=sepa&page=4')
  })

  it('links a case with the tab it was opened from, and finds the next other case', () => {
    const cases = [buildCaseDetail().summary, { ...buildCaseDetail().summary, id: caseIdSchema.parse('case-2') }]

    expect(caseHref(caseIdSchema.parse('case 1'), 'escalated')).toBe('/cases/case%201?status=escalated')
    expect(nextCase(cases, 'case-1')?.id).toBe('case-2')
    expect(nextCase(cases.slice(0, 1), 'case-1')).toBeUndefined()
  })

  it('says which cases a page shows', () => {
    expect(pageRange({ page: 3, pageSize: 50, total: 107 })).toStrictEqual({ first: 101, last: 107 })
    expect(pageRange({ page: 1, pageSize: 50, total: 0 })).toStrictEqual({ first: 0, last: 0 })
    expect(pageRange({ page: 99, pageSize: 50, total: 10 })).toStrictEqual({ first: 0, last: 0 })
    expect(lastPage({ pageSize: 50, total: 107 })).toBe(3)
    expect(lastPage({ pageSize: 50, total: 0 })).toBe(1)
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

describe('getReviewAvailability', () => {
  it('allows approving when the policy allows it', () => {
    expect(getReviewAvailability(buildCaseDetail(), VIEWER)).toEqual({
      type: 'reviewable',
      approveBlockedReason: null,
      ownProposal: false,
      policyAllows: true,
    })
  })

  it('blocks approving with the policy reason', () => {
    const detail = buildCaseDetail({ policy: { type: 'policyBlocked', reason: 'Amount is above the return limit' } })

    expect(getReviewAvailability(detail, VIEWER)).toEqual({
      type: 'reviewable',
      approveBlockedReason: 'The policy blocks this fix: Amount is above the return limit.',
      ownProposal: false,
      policyAllows: false,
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
      approveBlockedReason: 'You proposed this fix, so someone else must approve it.',
      ownProposal: true,
      policyAllows: true,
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
      approveBlockedReason: 'You approved this already. The next approval must come from someone else.',
    })
    expect(getReviewAvailability(approvedByAna, 'Ben')).toMatchObject({ approveBlockedReason: null })
    expect(getReviewAvailability(rejectedByAna, 'Ana')).toMatchObject({ approveBlockedReason: null })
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
