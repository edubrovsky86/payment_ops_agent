import { describe, expect, it } from 'vitest'

import { parseCaseFilters } from '../caseFilters'
import { IDLE_REVIEW_DECISION, reviewDecisionReducer } from '../reviewDecisionState'
import { countApprovals, getReviewAvailability } from '../reviewAvailability'
import { buildCaseDetail } from '../components/caseDetailData'

import type { ProposalView } from '../../../../contract/api'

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
    expect(getReviewAvailability(buildCaseDetail())).toEqual({ type: 'reviewable', approveBlockedReason: null })
  })

  it('blocks approving with the policy reason', () => {
    const detail = buildCaseDetail({ policy: { type: 'policyBlocked', reason: 'Amount is above the return limit' } })

    expect(getReviewAvailability(detail)).toEqual({
      type: 'reviewable',
      approveBlockedReason: 'Amount is above the return limit',
    })
  })

  it('offers nothing without an open proposal', () => {
    expect(getReviewAvailability(buildCaseDetail({ proposal: null, status: 'escalated' }))).toEqual({
      type: 'noOpenProposal',
    })

    expect(getReviewAvailability(buildCaseDetail({ proposalStatus: 'superseded' }))).toEqual({ type: 'noOpenProposal' })
  })
})

describe('countApprovals', () => {
  it('counts approvals only', () => {
    const approvals: ProposalView['approvals'] = [
      { reviewer: 'Ana', decision: 'approve', note: null, at: '2026-03-02T10:05:00.000Z' },
      { reviewer: 'Ben', decision: 'reject', note: 'no', at: '2026-03-02T10:06:00.000Z' },
    ]

    expect(countApprovals(buildCaseDetail({ approvals, approvalsRequired: 2 }).proposal!)).toBe(1)
  })
})

describe('reviewDecisionReducer', () => {
  it('moves from idle to decided and then stays decided', () => {
    const detail = buildCaseDetail()
    const decided = reviewDecisionReducer(IDLE_REVIEW_DECISION, { type: 'succeeded', detail })

    expect(decided).toEqual({ type: 'decided', detail })
    expect(reviewDecisionReducer(decided, { type: 'failed', message: 'late' })).toBe(decided)
  })

  it('records a failure and allows a new attempt', () => {
    const failed = reviewDecisionReducer(IDLE_REVIEW_DECISION, { type: 'failed', message: 'nope' })
    const detail = buildCaseDetail()

    expect(failed).toEqual({ type: 'failed', message: 'nope' })
    expect(reviewDecisionReducer(failed, { type: 'succeeded', detail })).toEqual({ type: 'decided', detail })
  })
})
