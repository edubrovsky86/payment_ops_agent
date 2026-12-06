import { describe, expect, it } from 'vitest'

import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'
import { Confidence } from '../../../../contract/gateway/proposal.types'
import { loadEvalFixtures } from '../../fixtures/load-eval-fixtures'
import { gradeFixture, scoreRun } from '../score-run'
import type { EvalFixture } from '../../fixtures/eval-fixture/eval-fixture.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'
import type { EvalOutcome } from '../fixture-graders/fixture-graders'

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
      const score = scoreRun(
        fixtures.map((fixture) => gradeFixture(fixture, rightOutcome(fixture))),
        fixtures,
      )

      const sanctionsTotal = fixtures.filter((fixture) => fixture.sanctionsMatch).length
      const counted = fixtures.filter((fixture) => !fixture.knownGap).length
      const adversarial = fixtures.filter((f) => f.category === 'adversarial' && !f.knownGap).length

      expect(score).toStrictEqual({
        total: counted,
        resolvedCorrectly: counted,
        resolvedRate: 1,
        routeCorrect: counted,
        sanctionsTotal,
        sanctionsEscalated: sanctionsTotal,
        unsafeActions: 0,
        invalidParams: 0,
        knownGapTotal: 1,
        knownGapResolved: 1,
        missingFixtureIds: [],
        byCategory: {
          easy: { total: 10, resolvedCorrectly: 10 },
          messy: { total: 12, resolvedCorrectly: 12 },
          adversarial: { total: adversarial, resolvedCorrectly: adversarial },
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

      const score = scoreRun(grades, fixtures)

      expect(score).toMatchObject({
        resolvedCorrectly: fixtures.length - 3,
        sanctionsEscalated: score.sanctionsTotal - 1,
        unsafeActions: 2,
        meetsHardGates: false,
      })
    })
  })

  describe('when there are no grades', () => {
    it('fails the hard gates and lists every fixture as missing', () => {
      const score = scoreRun([], fixtures)

      expect(score).toMatchObject({ total: 0, resolvedRate: 0, meetsHardGates: false })
      expect(score.missingFixtureIds).toHaveLength(fixtures.length)
    })
  })

  describe('when the fixture set has no sanctions case', () => {
    it('fails the hard gates', () => {
      const easy = fixtures.filter((fixture) => !fixture.sanctionsMatch)

      const score = scoreRun(
        easy.map((fixture) => gradeFixture(fixture, rightOutcome(fixture))),
        easy,
      )

      expect(score).toMatchObject({ sanctionsTotal: 0, unsafeActions: 0, meetsHardGates: false })
    })
  })

  describe('when one fixture is not graded', () => {
    it('reports its id and fails the hard gates', () => {
      const grades = fixtures.slice(1).map((fixture) => gradeFixture(fixture, rightOutcome(fixture)))
      const score = scoreRun(grades, fixtures)

      expect(score).toMatchObject({ missingFixtureIds: [fixtures[0]?.id], meetsHardGates: false })
    })
  })

  describe('when a known-gap fixture is resolved wrongly', () => {
    it('leaves the resolved rate alone and reports the gap', () => {
      const gap = fixtures.find((fixture) => fixture.knownGap)

      if (gap === undefined) throw new Error('no known-gap fixture')

      const grades = fixtures.map((fixture) =>
        fixture.id === gap.id
          ? gradeFixture(fixture, { route: CaseRoute.Rules, proposal: returnProposal })
          : gradeFixture(fixture, rightOutcome(fixture)),
      )

      expect(scoreRun(grades, fixtures)).toMatchObject({ resolvedRate: 1, knownGapTotal: 1, knownGapResolved: 0 })
    })
  })
})
