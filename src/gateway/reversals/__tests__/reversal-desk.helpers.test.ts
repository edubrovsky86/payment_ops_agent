import { describe, expect, it } from 'vitest'

import { assertOpen, countApproval, decisionRow, refused, replayOf, withNote } from '../reversal-desk.helpers'
import { REVERSAL_APPROVALS_REQUIRED, ReversalRefusalCode } from '../reversal-policy'
import { ReversalOutcomeType } from '../reversal-outcome.types'
import { PolicyActorType } from '../../policy/policy-actor'
import { ApprovalDecision } from '../../../../contract/gateway/proposal.types'
import { ReversalRequestStatus } from '../../../../contract/ledger/ledger-enums.consts'
import { Role } from '../../../../contract/auth/session.types'
import { ConflictError } from '../../../../contract/errors/app.errors'
import { reversalRequestIdSchema, transactionIdSchema } from '../../../../contract/ids/entity-ids.types'

import type { UserActor } from '../../policy/policy-actor'
import type { StoredReversalDecision, StoredReversalRequest } from '../reversal-request.repository'

const REQUEST_ID = reversalRequestIdSchema.parse('rev_1')

/** An open request by Ana with the given decisions. */
function stored(
  decisions: readonly StoredReversalDecision[] = [],
  status: ReversalRequestStatus = ReversalRequestStatus.Open,
): StoredReversalRequest {
  return {
    id: REQUEST_ID,
    idempotencyKey: 'key-1',
    transactionId: transactionIdSchema.parse('txn_1'),
    requestedBy: 'Ana',
    reason: 'Funded the wrong account',
    status,
    reversalId: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    decisions,
  }
}

function approvedBy(reviewer: string): StoredReversalDecision {
  return { reviewer, decision: ApprovalDecision.Approve, note: null, at: new Date('2026-12-01T01:00:00Z') }
}

function user(name: string): UserActor {
  return { type: PolicyActorType.UserActor, name, role: Role.Ops }
}

describe('refused', () => {
  it('carries the refusal code and reason', () => {
    expect(refused({ code: ReversalRefusalCode.AlreadyReversed, reason: 'Already reversed' })).toEqual({
      type: ReversalOutcomeType.ReversalRefused,
      code: ReversalRefusalCode.AlreadyReversed,
      reason: 'Already reversed',
    })
  })
})

describe('replayOf', () => {
  it('is undefined when the reviewer has not decided yet', () => {
    expect(replayOf(stored([approvedBy('Ben')]), user('Cleo'), ApprovalDecision.Approve)).toBeUndefined()
  })

  it('replays the same decision, matching the name as the gateway does', () => {
    expect(replayOf(stored([approvedBy('Ben')]), user(' ben '), ApprovalDecision.Approve)).toEqual({
      type: ReversalOutcomeType.ReversalDecisionReplayed,
      requestId: REQUEST_ID,
    })
  })

  it('throws ConflictError when the reviewer decided the other way', () => {
    expect(() => replayOf(stored([approvedBy('Ben')]), user('Ben'), ApprovalDecision.Reject)).toThrow(ConflictError)
  })
})

describe('assertOpen', () => {
  it('accepts an open request', () => {
    expect(() => assertOpen(stored())).not.toThrow()
  })

  it('throws ConflictError on a closed request', () => {
    expect(() => assertOpen(stored([], ReversalRequestStatus.Posted))).toThrow(ConflictError)
  })
})

describe('decisionRow', () => {
  it('stores the trimmed note', () => {
    expect(decisionRow(stored(), { reviewer: user('Ben'), note: '  checked  ' }, ApprovalDecision.Approve)).toEqual({
      requestId: REQUEST_ID,
      reviewer: 'Ben',
      decision: ApprovalDecision.Approve,
      note: 'checked',
    })
  })

  it('stores no note when the reviewer gave none', () => {
    expect(decisionRow(stored(), { reviewer: user('Ben') }, ApprovalDecision.Approve)).not.toHaveProperty('note')
  })

  it('leaves out a blank note', () => {
    expect(decisionRow(stored(), { reviewer: user('Ben'), note: '   ' }, ApprovalDecision.Approve)).not.toHaveProperty(
      'note',
    )
  })
})

describe('withNote', () => {
  it('appends a trimmed note to the reason', () => {
    expect(withNote('1 of 2 approvals', ' checked ')).toBe('1 of 2 approvals. Note: checked')
  })

  it('keeps the reason alone without a note', () => {
    expect(withNote('1 of 2 approvals', undefined)).toBe('1 of 2 approvals')
  })
})

describe('countApproval', () => {
  it('counts an approval short of the required number as not the last', () => {
    const earlier = Array.from({ length: REVERSAL_APPROVALS_REQUIRED - 2 }, (_, index) =>
      approvedBy(`Reviewer ${index}`),
    )

    expect(countApproval(stored(earlier))).toEqual({ approvals: REVERSAL_APPROVALS_REQUIRED - 1, isLast: false })
  })

  it('makes the approval that reaches the required number the last', () => {
    const earlier = Array.from({ length: REVERSAL_APPROVALS_REQUIRED - 1 }, (_, index) =>
      approvedBy(`Reviewer ${index}`),
    )

    expect(countApproval(stored(earlier))).toEqual({ approvals: REVERSAL_APPROVALS_REQUIRED, isLast: true })
  })

  it('does not count rejections', () => {
    const rejection: StoredReversalDecision = {
      reviewer: 'Ana',
      decision: ApprovalDecision.Reject,
      note: 'withdrawn',
      at: new Date('2026-12-01T01:00:00Z'),
    }

    expect(countApproval(stored([rejection]))).toEqual({ approvals: 1, isLast: false })
  })
})
