import { describe, expect, it } from 'vitest'

import { ValidationError } from '../../../contract/errors/app.errors'
import { assertLease, assertTransition, isAllowedTransition, restartsAttempts } from '../case-transitions'
import { InvalidCaseTransitionError } from '../case.errors'
import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { caseIdSchema } from '../../../contract/ids/entity-ids.types'

const N = CaseStatus.New
const P = CaseStatus.Processing
const R = CaseStatus.NeedsReview
const A = CaseStatus.AwaitingInfo
const E = CaseStatus.Escalated
const C = CaseStatus.Closed

/** The transition table of src/cases/README.md, one row per allowed change. */
const ALLOWED: readonly (readonly [CaseStatus, CaseStatus])[] = [
  [N, P],
  [P, P],
  [P, R],
  [P, E],
  [R, R],
  [R, C],
  [R, A],
  [R, E],
  [E, R],
  [A, N],
]

describe('isAllowedTransition', () => {
  describe('over every pair of statuses', () => {
    it('allows exactly the changes of the transition table', () => {
      const statuses = Object.values(CaseStatus)
      const pairs = statuses.flatMap((from) => statuses.map((to) => [from, to] as const))

      const allowed = pairs.filter(([from, to]) => isAllowedTransition(from, to))

      expect(allowed).toStrictEqual(pairs.filter(([from, to]) => ALLOWED.some(([f, t]) => f === from && t === to)))
      expect(allowed).toHaveLength(ALLOWED.length)
    })
  })

  describe('from closed', () => {
    it('allows nothing', () => {
      expect(Object.values(CaseStatus).some((to) => isAllowedTransition(C, to))).toBe(false)
    })
  })
})

describe('assertTransition', () => {
  describe('when the change is in the table', () => {
    it('returns', () => {
      expect(() => assertTransition(N, P)).not.toThrow()
    })
  })

  describe('when the change is not in the table', () => {
    it('throws a conflict naming both statuses', () => {
      const attempt = (): void => assertTransition(C, N)

      expect(attempt).toThrow(InvalidCaseTransitionError)
      expect(attempt).toThrow('A closed case cannot become new')
    })
  })
})

const CASE_ID = caseIdSchema.parse('case-1')
const WORKER = 'worker-a'

describe('assertLease', () => {
  describe('when only a change out of processing names the lease holder', () => {
    it('returns', () => {
      expect(() => assertLease({ caseId: CASE_ID, from: P, to: R, lockedBy: WORKER })).not.toThrow()
      expect(() => assertLease({ caseId: CASE_ID, from: R, to: C })).not.toThrow()
    })
  })

  describe('when a change out of processing has no lease holder', () => {
    it('throws a validation error', () => {
      expect(() => assertLease({ caseId: CASE_ID, from: P, to: E })).toThrow(
        new ValidationError('Leaving processing needs the case processor that holds the lease'),
      )
    })
  })

  describe('when another change names a lease holder', () => {
    it('throws a validation error', () => {
      expect(() => assertLease({ caseId: CASE_ID, from: R, to: E, lockedBy: WORKER })).toThrow(
        new ValidationError('Only a processing case has a lease'),
      )
    })
  })
})

describe('restartsAttempts', () => {
  it.each([
    [A, N, true],
    [E, R, true],
    [P, R, false],
    [P, E, false],
    [R, R, false],
    [R, E, false],
  ] as const)('%s to %s restarts the attempts: %s', (from, to, expected) => {
    expect(restartsAttempts({ caseId: CASE_ID, from, to })).toBe(expected)
  })
})
