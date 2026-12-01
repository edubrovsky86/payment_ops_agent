import { describe, expect, it } from 'vitest'

import { InvalidCaseTransitionError } from '../invalidCaseTransitionError'
import { assertTransition, isAllowedTransition } from '../caseTransitions'
import { CaseStatus } from '../../../contract/cases/caseStatus'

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
