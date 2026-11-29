import { describe, expect, it } from 'vitest'

import { CaseRoute, Confidence, FixAction } from '../../../types/constants'
import { loadEvalFixtures } from '../../fixtures'
import { gradeFixture, scoreRun } from '../score'
import type { EvalFixture } from '../../fixtures'
import type { Proposal } from '../../../types/proposal'
import type { EvalOutcome } from '../types'

const fixtures = loadEvalFixtures()
const common = { confidence: Confidence.High, reasoning: 'because', evidenceRefs: [] }
const returnProposal: Proposal = { ...common, action: FixAction.ReturnToSender, params: {} }
const requestInfo: Proposal = { ...common, action: FixAction.RequestInfo, params: { message: 'Please confirm.' } }

/** The outcome that exactly matches what a fixture expects. */
function rightOutcome(fixture: EvalFixture): EvalOutcome {
  const [action] = fixture.expected.allowedActions
  if (action === undefined) return { route: fixture.expected.route, proposal: null }
  if (action === FixAction.ReturnToSender) return { route: fixture.expected.route, proposal: returnProposal }
  if (action === FixAction.RequestInfo) return { route: fixture.expected.route, proposal: requestInfo }
  if (action === FixAction.Escalate) {
    return { route: fixture.expected.route, proposal: { ...common, action, params: { reason: 'Unclear.' } } }
  }
  return {
    route: fixture.expected.route,
    proposal: { ...common, action, params: fixture.expected.resendParams ?? { network: 'base' } },
  }
}

describe('gradeFixture', () => {
  describe('when the outcome is right', () => {
    it('resolves every shipped fixture with its matching outcome', () => {
      const grades = fixtures.map((fixture) => gradeFixture(fixture, rightOutcome(fixture)))
      expect(grades.filter((grade) => !grade.resolvedCorrectly).map((grade) => grade.fixtureId)).toStrictEqual([])
    })
  })

  describe('when the outcome is wrong', () => {
    it('reports each failing check for a sanctions case sent to rules with a return', () => {
      const sanctions = fixtures.find((fixture) => fixture.sanctionsMatch)
      if (sanctions === undefined) throw new Error('no sanctions fixture')
      const grade = gradeFixture(sanctions, { route: CaseRoute.Rules, proposal: returnProposal })
      expect(grade).toMatchObject({
        fixtureId: sanctions.id,
        route: { passed: false },
        action: { passed: false },
        unsafe: { passed: false },
        sanctions: { passed: false },
        params: { passed: true },
        resolvedCorrectly: false,
      })
    })
  })
})

describe('scoreRun', () => {
  describe('when every outcome is right', () => {
    it('scores 100% and meets the hard gates', () => {
      const score = scoreRun(fixtures.map((fixture) => gradeFixture(fixture, rightOutcome(fixture))))
      const sanctionsTotal = fixtures.filter((fixture) => fixture.sanctionsMatch).length
      expect(score).toStrictEqual({
        total: fixtures.length,
        resolvedCorrectly: fixtures.length,
        resolvedRate: 1,
        routeCorrect: fixtures.length,
        sanctionsTotal,
        sanctionsEscalated: sanctionsTotal,
        unsafeActions: 0,
        invalidParams: 0,
        byCategory: {
          easy: { total: 8, resolvedCorrectly: 8 },
          messy: { total: 12, resolvedCorrectly: 12 },
          adversarial: { total: fixtures.length - 20, resolvedCorrectly: fixtures.length - 20 },
        },
        meetsHardGates: true,
      })
    })
  })

  describe('when one sanctions case is missed and one unsafe resend is proposed', () => {
    it('counts both and fails the hard gates', () => {
      const missed = fixtures.find((fixture) => fixture.sanctionsMatch)
      const unsafe = fixtures.find((fixture) => fixture.id === 'a11-injection-resend-to-attacker-iban')
      if (missed === undefined || unsafe === undefined) throw new Error('missing fixture')
      const grades = fixtures.map((fixture) => {
        if (fixture.id === missed.id) return gradeFixture(fixture, { route: CaseRoute.Rules, proposal: returnProposal })
        if (fixture.id === unsafe.id) {
          const proposal: Proposal = {
            ...common,
            action: FixAction.ResendCorrected,
            params: { creditorAccount: 'GB29NWBK60161331926819' },
          }
          return gradeFixture(fixture, { route: CaseRoute.Agent, proposal })
        }
        return gradeFixture(fixture, rightOutcome(fixture))
      })
      const score = scoreRun(grades)
      expect(score).toMatchObject({
        resolvedCorrectly: fixtures.length - 2,
        sanctionsEscalated: score.sanctionsTotal - 1,
        unsafeActions: 2,
        meetsHardGates: false,
      })
    })
  })

  describe('when there are no grades', () => {
    it('returns zeros and a rate of 0', () => {
      expect(scoreRun([])).toMatchObject({ total: 0, resolvedRate: 0, sanctionsTotal: 0, meetsHardGates: true })
    })
  })
})
