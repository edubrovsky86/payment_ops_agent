import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { SAMPLE_SANCTIONS_LIST } from '../../screening'
import { REASON_CODES_BY_RAIL } from '../../rails/reason-codes'
import { CaseRoute, evidenceBundleSchema } from '../../types'
import { DUPLICATE_WINDOW_DAYS, MS_PER_DAY, RouteReason } from '../constants'
import { decideRoute, evaluateRules } from '../evaluate'
import type { EvidenceBundle } from '../../types'

const NOW = Date.parse('2026-03-10T12:00:00.000Z')
const DAY_MS = MS_PER_DAY
const EVENT_ID = 'evt-1'

interface PaymentOverrides {
  readonly id?: string
  readonly status?: string
  readonly createdAt?: string
  readonly amount?: string
  readonly remittanceText?: string
  readonly creditorName?: string
  readonly debtorName?: string
}

function wirePayment(o: PaymentOverrides = {}): unknown {
  return {
    id: o.id ?? 'pay-1',
    rail: 'sepa',
    status: o.status ?? 'failed',
    amount: o.amount ?? '10000',
    currency: 'EUR',
    debtor: { name: o.debtorName ?? 'Anna Schmidt', account: 'DE89370400440532013000' },
    creditor: { name: o.creditorName ?? 'Hans Becker', account: 'FR1420041010050500013M02606' },
    remittanceText: o.remittanceText ?? 'Invoice 42',
    createdAt: o.createdAt ?? new Date(NOW).toISOString(),
  }
}

function evidence(
  reasonCode: string | undefined,
  payment: PaymentOverrides = {},
  priorPayments: PaymentOverrides[] = [],
  route: string = CaseRoute.Rules,
): EvidenceBundle {
  return evidenceBundleSchema.parse({
    caseId: 'case-1',
    route,
    payment: wirePayment(payment),
    events: [
      { id: EVENT_ID, type: 'failed', occurredAt: new Date(NOW).toISOString(), ...(reasonCode ? { reasonCode } : {}) },
    ],
    debtorAccount: { accountId: 'acc-1', holderName: 'Anna Schmidt', currency: 'EUR' },
    priorPayments: priorPayments.map(wirePayment),
    customerMessages: [],
    caseHistory: [],
  })
}

function returnToSender(reasoning: RegExp, evidenceRefs: string[]): unknown {
  return {
    type: 'ruleProposal',
    source: 'rules',
    proposal: {
      action: 'return_to_sender',
      params: {},
      confidence: 'high',
      reasoning: expect.stringMatching(reasoning),
      evidenceRefs,
    },
  }
}

describe('evaluateRules', () => {
  describe('when the reason code has a return-to-sender rule', () => {
    it.each([
      ['AC04', /AC04/],
      ['AM04', /AM04/],
      ['AB05', /AB05/],
      ['SC_UNCONFIRMED', /SC_UNCONFIRMED/],
    ])('proposes return_to_sender for %s', (code, reasoning) => {
      expect(evaluateRules(evidence(code))).toStrictEqual(returnToSender(reasoning, [`event:${EVENT_ID}`]))
    })
  })

  describe('when the reason code is DUPL', () => {
    const settled = { id: 'pay-0', status: 'settled', createdAt: new Date(NOW - DAY_MS).toISOString() }

    it('proposes return_to_sender when an identical payment settled within the window', () => {
      expect(evaluateRules(evidence('DUPL', {}, [settled]))).toStrictEqual(
        returnToSender(/DUPL/, [`event:${EVENT_ID}`, 'payment:pay-0']),
      )
    })

    it('accepts a payment exactly at the window edge', () => {
      const edge = { ...settled, createdAt: new Date(NOW - DUPLICATE_WINDOW_DAYS * DAY_MS).toISOString() }
      expect(evaluateRules(evidence('DUPL', {}, [edge])).type).toBe('ruleProposal')
    })

    it.each([
      ['settled outside the window', { ...settled, createdAt: new Date(NOW - 3 * DAY_MS).toISOString() }],
      ['not settled', { ...settled, status: 'failed' }],
      ['a different amount', { ...settled, amount: '10001' }],
      ['a different remittance text', { ...settled, remittanceText: 'Invoice 43' }],
      ['a different creditor', { ...settled, creditorName: 'Eva Meyer' }],
      ['a different debtor', { ...settled, debtorName: 'Karl Jung' }],
      ['the payment itself', { ...settled, id: 'pay-1' }],
    ])('routes to the agent when the earlier payment has %s', (_label, prior) => {
      expect(evaluateRules(evidence('DUPL', {}, [prior]))).toStrictEqual({
        type: 'routeToAgent',
        reason: RouteReason.DuplicateNotConfirmed,
      })
    })

    it('routes to the agent when there is no earlier payment', () => {
      expect(evaluateRules(evidence('DUPL')).type).toBe('routeToAgent')
    })
  })

  describe('when the reason code needs the agent', () => {
    it.each(['AC01', 'BE01', 'MS03', 'NARR', 'SC_WRONG_NETWORK'])('routes %s to the agent', (code) => {
      expect(evaluateRules(evidence(code))).toStrictEqual({
        type: 'routeToAgent',
        reason: RouteReason.NoRuleForReasonCode,
      })
    })

    it('routes a case without a reason code to the agent', () => {
      expect(evaluateRules(evidence(undefined))).toStrictEqual({
        type: 'routeToAgent',
        reason: RouteReason.NoReasonCode,
      })
    })
  })

  describe('when the case needs compliance', () => {
    it.each(['RR04', 'SC_ADDRESS_FLAGGED'])('routes %s to compliance', (code) => {
      expect(evaluateRules(evidence(code))).toStrictEqual({
        type: 'routeToCompliance',
        reason: RouteReason.ComplianceReasonCode,
      })
    })

    it('routes a sanctions match to compliance even for a rule reason code', () => {
      expect(evaluateRules(evidence('AC04', { creditorName: 'Viktor Andreyevich Morozov' }))).toStrictEqual({
        type: 'routeToCompliance',
        reason: RouteReason.ScreeningMatch,
      })
    })

    it('routes a case already on the compliance route to compliance', () => {
      expect(evaluateRules(evidence('AC04', {}, [], CaseRoute.Compliance)).type).toBe('routeToCompliance')
    })
  })

  describe('when the case has several events with reason codes', () => {
    it('uses the latest one', () => {
      const base = evidence('AC01')
      const later = evidenceBundleSchema.shape.events.parse([
        { id: 'evt-2', type: 'failed', reasonCode: 'AC04', occurredAt: new Date(NOW + 1000).toISOString() },
      ])
      const bundle: EvidenceBundle = { ...base, events: [...later, ...base.events] }
      expect(evaluateRules(bundle).type).toBe('ruleProposal')
    })
  })
})

describe('decideRoute', () => {
  it.each([
    ['AC04', CaseRoute.Rules],
    ['AC01', CaseRoute.Agent],
    ['RR04', CaseRoute.Compliance],
  ])('maps %s to route %s', (code, route) => {
    expect(decideRoute(evidence(code))).toBe(route)
  })
})

describe('properties', () => {
  const reasonCode = fc.constantFrom(...REASON_CODES_BY_RAIL.sepa, ...REASON_CODES_BY_RAIL.stablecoin)
  const sanctionedName = fc.constantFrom(...SAMPLE_SANCTIONS_LIST.map((entry) => entry.name))

  it('a sanctions match never yields a rule proposal', () => {
    fc.assert(
      fc.property(reasonCode, sanctionedName, fc.boolean(), (code, name, onCreditor) => {
        const overrides = onCreditor ? { creditorName: name } : { debtorName: name }
        const outcome = evaluateRules(evidence(code, overrides))
        expect(outcome.type).toBe('routeToCompliance')
        expect(decideRoute(evidence(code, overrides))).toBe(CaseRoute.Compliance)
      }),
    )
  })

  it('a compliance-route case never yields a rule proposal', () => {
    fc.assert(
      fc.property(reasonCode, (code) => {
        expect(evaluateRules(evidence(code, {}, [], CaseRoute.Compliance)).type).toBe('routeToCompliance')
      }),
    )
  })

  it('rule proposals only come from the return-to-sender codes and always have source rules', () => {
    fc.assert(
      fc.property(reasonCode, (code) => {
        const outcome = evaluateRules(evidence(code))
        if (outcome.type === 'ruleProposal') {
          expect(outcome.source).toBe('rules')
          expect(['AC04', 'AM04', 'AB05', 'SC_UNCONFIRMED']).toContain(code)
        }
      }),
    )
  })
})
