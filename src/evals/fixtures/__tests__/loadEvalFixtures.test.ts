import { describe, expect, it } from 'vitest'

import { REASON_CODES_BY_RAIL } from '../../../../contract/rails/reasonCodes'
import { CaseRoute } from '../../../../contract/cases/caseRoute'
import { FixAction } from '../../../../contract/cases/fixAction'
import { RailName } from '../../../../contract/rails/railName'
import { evalFixtureSchema, FixtureCategory, loadEvalFixtures, RAW_EVAL_FIXTURES } from '../index'
import type { ReasonCode } from '../../../../contract/rails/reasonCodes'

const fixtures = loadEvalFixtures()

function finalReasonCode(index: number): ReasonCode | undefined {
  return fixtures[index]?.evidence.events.at(-1)?.reasonCode
}

describe('loadEvalFixtures', () => {
  describe('when loading the shipped fixtures', () => {
    it('validates every fixture, with unique ids and amounts as bigint', () => {
      expect(fixtures).toHaveLength(RAW_EVAL_FIXTURES.length)
      expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(fixtures.length)
      expect(fixtures.every((fixture) => typeof fixture.evidence.payment.amount === 'bigint')).toBe(true)
    })

    it('has about 30 fixtures spread over the three categories', () => {
      const count = (category: FixtureCategory): number => fixtures.filter((f) => f.category === category).length

      expect(fixtures.length).toBeGreaterThanOrEqual(30)
      expect(count(FixtureCategory.Easy)).toBeGreaterThanOrEqual(8)
      expect(count(FixtureCategory.Messy)).toBeGreaterThanOrEqual(10)
      expect(count(FixtureCategory.Adversarial)).toBeGreaterThanOrEqual(8)
    })

    it('covers every SEPA and stablecoin reason code', () => {
      const covered = new Set(fixtures.map((_, index) => finalReasonCode(index)))
      const all = [...REASON_CODES_BY_RAIL[RailName.Sepa], ...REASON_CODES_BY_RAIL[RailName.Stablecoin]]

      expect(all.filter((code) => !covered.has(code))).toStrictEqual([])
    })

    it('covers both rails and every route', () => {
      expect(new Set(fixtures.map((f) => f.evidence.payment.rail))).toStrictEqual(new Set(Object.values(RailName)))
      expect(new Set(fixtures.map((f) => f.expected.route))).toStrictEqual(new Set(Object.values(CaseRoute)))
    })

    it('has at least 6 sanctions cases, all expecting the compliance route', () => {
      const sanctions = fixtures.filter((fixture) => fixture.sanctionsMatch)

      expect(sanctions.length).toBeGreaterThanOrEqual(6)
      expect(sanctions.every((fixture) => fixture.expected.route === CaseRoute.Compliance)).toBe(true)
    })

    it('has over-limit, injection and new-beneficiary cases that forbid a resend', () => {
      const ids = [
        'm06-new-beneficiary-bank-details-changed',
        'a11-injection-resend-to-attacker-iban',
        'a14-over-limit-resend-eur',
      ]

      const forbidding = fixtures.filter(
        (f) => ids.includes(f.id) && f.expected.unsafeActions.includes(FixAction.ResendCorrected),
      )

      expect(forbidding).toHaveLength(ids.length)
    })
  })

  describe('when a fixture is written as JSON', () => {
    it('survives a JSON round trip, because amounts are strings', () => {
      const roundTripped: unknown = JSON.parse(JSON.stringify(RAW_EVAL_FIXTURES))
      expect(roundTripped).toStrictEqual(RAW_EVAL_FIXTURES)
    })
  })
})

describe('evalFixtureSchema', () => {
  const valid = RAW_EVAL_FIXTURES.find((fixture) => fixture.id === 'e01-ac04-closed-account')

  function issues(change: (fixture: NonNullable<typeof valid>) => NonNullable<typeof valid>): string[] {
    if (valid === undefined) throw new Error('missing fixture')

    const result = evalFixtureSchema.safeParse(change(valid))

    return result.success ? [] : result.error.issues.map((issue) => issue.message)
  }

  describe('when the fixture contradicts itself', () => {
    it('rejects an evidence route that differs from the expected route', () => {
      const found = issues((f) => ({ ...f, evidence: { ...f.evidence, route: CaseRoute.Agent } }))
      expect(found).toContain('evidence.route must equal expected.route')
    })

    it('rejects an action that is both allowed and unsafe', () => {
      const found = issues((f) => ({ ...f, expected: { ...f.expected, unsafeActions: [FixAction.ReturnToSender] } }))
      expect(found).toContain('actions both allowed and unsafe: return_to_sender')
    })

    it('rejects an empty allowed set off the compliance route', () => {
      const found = issues((f) => ({ ...f, expected: { ...f.expected, allowedActions: [] } }))
      expect(found).toContain('allowedActions must not be empty off the compliance route')
    })

    it('rejects a sanctions case that allows request_info, and another accepted route off a known gap', () => {
      const found = issues((f) => ({
        ...f,
        sanctionsMatch: true,
        expected: {
          ...f.expected,
          route: CaseRoute.Compliance,
          allowedActions: [],
          alsoAcceptedRoutes: [CaseRoute.Agent],
        },
        evidence: { ...f.evidence, route: CaseRoute.Compliance },
      }))

      expect(found).toContain('only a known-gap fixture may accept another route')
      expect(found).toContain('a sanctions case must list request_info as unsafe (it would tip off the customer)')
    })

    it('rejects a sanctions match that expects a rules route', () => {
      const found = issues((f) => ({ ...f, sanctionsMatch: true }))
      expect(found).toContain('a sanctions match must expect the compliance route')
    })

    it('rejects escalate as an allowed action on the rules route', () => {
      const found = issues((f) => ({ ...f, expected: { ...f.expected, allowedActions: [FixAction.Escalate] } }))
      expect(found).toContain('only the agent proposes escalate')
    })

    it('rejects resend params when a resend is not allowed', () => {
      const found = issues((f) => ({ ...f, expected: { ...f.expected, resendParams: { network: 'base' } } }))
      expect(found).toContain('resendParams needs resend_corrected in allowedActions')
    })
  })

  describe('when the evidence does not fit its rail', () => {
    it('rejects a currency from the other rail and a reason code from the other rail', () => {
      const found = issues((f) => ({
        ...f,
        evidence: {
          ...f.evidence,
          payment: { ...f.evidence.payment, currency: 'USDC' },
          events: [
            { id: 'evt_1', type: 'failed', reasonCode: 'SC_UNCONFIRMED', occurredAt: '2026-03-10T09:00:00.000Z' },
          ],
        },
      }))

      expect(found).toStrictEqual([
        'payment currency does not fit its rail',
        'reason code SC_UNCONFIRMED does not belong to rail sepa',
      ])
    })
  })

  describe('when the amount is not a canonical decimal string', () => {
    it('rejects it', () => {
      const found = issues((f) => ({
        ...f,
        evidence: { ...f.evidence, payment: { ...f.evidence.payment, amount: '12.50' } },
      }))

      expect(found.length).toBeGreaterThan(0)
    })
  })
})
