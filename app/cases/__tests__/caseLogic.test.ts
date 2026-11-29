import { describe, expect, it } from 'vitest'

import { caseIdSchema } from '../../../src/types'
import { createFixtureApiClient } from '../../api-client/fixtureApiClient'
import { parseCaseFilters } from '../caseFilters'
import { IDLE_REVIEW_DECISION, reviewDecisionReducer } from '../reviewDecisionState'
import { countApprovals, getReviewAvailability } from '../reviewAvailability'

const client = createFixtureApiClient()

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
  it('allows approving when the policy allows it', async () => {
    const detail = await client.getCase(caseIdSchema.parse('case-1043'))
    expect(getReviewAvailability(detail)).toEqual({ type: 'reviewable', approveBlockedReason: null })
  })

  it('blocks approving with the policy reason', async () => {
    const detail = await client.getCase(caseIdSchema.parse('case-1042'))
    expect(getReviewAvailability(detail)).toEqual({
      type: 'reviewable',
      approveBlockedReason: 'Amount is above the single-approval limit: a second reviewer is needed',
    })
  })

  it('offers nothing without an open proposal', async () => {
    const detail = await client.getCase(caseIdSchema.parse('case-1051'))
    expect(getReviewAvailability(detail)).toEqual({ type: 'noOpenProposal' })
  })
})

describe('countApprovals', () => {
  it('counts approvals only', async () => {
    const detail = await client.getCase(caseIdSchema.parse('case-1043'))
    expect(countApprovals(detail.proposal!)).toBe(0)
  })
})

describe('reviewDecisionReducer', () => {
  it('moves from idle through submitting to decided and then stays decided', async () => {
    const detail = await client.getCase(caseIdSchema.parse('case-1043'))
    const submitting = reviewDecisionReducer(IDLE_REVIEW_DECISION, { type: 'submitted' })
    const decided = reviewDecisionReducer(submitting, { type: 'succeeded', detail })
    expect(submitting).toEqual({ type: 'submitting' })
    expect(decided).toEqual({ type: 'decided', detail })
    expect(reviewDecisionReducer(decided, { type: 'failed', message: 'late' })).toBe(decided)
  })

  it('records a failure and allows a new attempt', () => {
    const failed = reviewDecisionReducer({ type: 'submitting' }, { type: 'failed', message: 'nope' })
    expect(failed).toEqual({ type: 'failed', message: 'nope' })
    expect(reviewDecisionReducer(failed, { type: 'submitted' })).toEqual({ type: 'submitting' })
  })
})
