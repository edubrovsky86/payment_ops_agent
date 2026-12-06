import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { SAMPLE_SANCTIONS_LIST } from '../../screening/sanctions-list.consts'
import { REASON_CODES_BY_RAIL, reasonCodeSchema } from '../../../contract/rails/reason-codes'
import { CaseRoute } from '../../../contract/cases/case-enums.consts'
import { evidenceBundleSchema } from '../../../contract/cases/evidence-bundle.types'
import { proposalSchema } from '../../../contract/gateway/proposal.types'
import { DUPLICATE_WINDOW_DAYS, MS_PER_DAY } from '../evaluate-rules/find-settled-duplicate'
import { RouteReason } from '../evaluate-rules/rules-outcome.types'
import { decideRoute, evaluateRules } from '../evaluate-rules/evaluate-rules'
import type { ReasonCode } from '../../../contract/rails/reason-codes'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { RulesOutcome } from '../evaluate-rules/rules-outcome.types'

interface PaymentOverrides {
  readonly id?: string
  readonly status?: string
  readonly createdAt?: string
  readonly settledAt?: string
  readonly amount?: string
  readonly remittanceText?: string
  readonly creditorName?: string
  readonly debtorName?: string
}

const NOW = Date.parse('2026-03-10T12:00:00.000Z')
const DAY_MS = MS_PER_DAY
const EVENT_ID = 'evt-1'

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
    ...(o.settledAt ? { settledAt: o.settledAt } : {}),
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

function withFailure(base: EvidenceBundle, failureReasonCode: string, events: unknown[]): EvidenceBundle {
  return {
    ...base,
    failureReasonCode: reasonCodeSchema.parse(failureReasonCode),
    events: evidenceBundleSchema.shape.events.parse(events),
  }
}

function failedEvent(id: string, reasonCode: string, offsetMs: number, type = 'failed'): unknown {
  return { id, type, reasonCode, occurredAt: new Date(NOW + offsetMs).toISOString() }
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

    it('measures the window from settledAt when the earlier payment has one', () => {
      const lateSettle = { ...settled, createdAt: new Date(NOW - 10 * DAY_MS).toISOString() }
      const settledRecently = { ...lateSettle, settledAt: new Date(NOW - DAY_MS).toISOString() }

      expect(evaluateRules(evidence('DUPL', {}, [settledRecently])).type).toBe('ruleProposal')
      expect(evaluateRules(evidence('DUPL', {}, [lateSettle])).type).toBe('routeToAgent')
    })

    it('rejects a settlement 1 ms outside the window', () => {
      const outside = { ...settled, settledAt: new Date(NOW - DUPLICATE_WINDOW_DAYS * DAY_MS - 1).toISOString() }
      expect(evaluateRules(evidence('DUPL', {}, [outside])).type).toBe('routeToAgent')
    })

    it('rejects an earlier payment that settled after this one was created', () => {
      const later = { ...settled, createdAt: new Date(NOW + 1000).toISOString() }
      expect(evaluateRules(evidence('DUPL', {}, [later])).type).toBe('routeToAgent')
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

  describe('when the bundle names the failure reason', () => {
    const base = evidence('AC01')

    it('uses failureReasonCode and refs the matching event', () => {
      const bundle = withFailure(base, 'AC04', [failedEvent('evt-a', 'AC01', 0), failedEvent('evt-b', 'AC04', -1000)])
      expect(evaluateRules(bundle)).toStrictEqual(returnToSender(/AC04/, ['event:evt-b']))
    })

    it('refs the payment when no event carries the code', () => {
      const bundle = withFailure(base, 'AC04', [failedEvent('evt-a', 'AC01', 0)])
      expect(evaluateRules(bundle)).toStrictEqual(returnToSender(/AC04/, ['payment:pay-1']))
    })
  })

  describe('when the failure reason is inferred from events', () => {
    const base = evidence('AC01')

    it('uses the latest failure event whatever the array order', () => {
      const events = [failedEvent('evt-a', 'AC01', 0), failedEvent('evt-b', 'AC04', 1000)]

      expect(evaluateRules({ ...base, events: evidenceBundleSchema.shape.events.parse(events) })).toStrictEqual(
        returnToSender(/AC04/, ['event:evt-b']),
      )

      expect(
        evaluateRules({ ...base, events: evidenceBundleSchema.shape.events.parse([...events].reverse()) }),
      ).toStrictEqual(returnToSender(/AC04/, ['event:evt-b']))
    })

    it('breaks a tie on occurredAt by event id', () => {
      const events = [failedEvent('evt-b', 'AC01', 0), failedEvent('evt-a', 'AC04', 0)]
      expect(evaluateRules({ ...base, events: evidenceBundleSchema.shape.events.parse(events) })).toStrictEqual(
        returnToSender(/AC04/, ['event:evt-a']),
      )
    })

    it('ignores events that are not failures, rejections or returns', () => {
      const events = [failedEvent('evt-a', 'AC01', 0), failedEvent('evt-b', 'AC04', 1000, 'resolved')]
      expect(evaluateRules({ ...base, events: evidenceBundleSchema.shape.events.parse(events) }).type).toBe(
        'routeToAgent',
      )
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

const EXPECTED_OUTCOME: Readonly<Record<ReasonCode, RulesOutcome['type']>> = {
  AC01: 'routeToAgent',
  AC04: 'ruleProposal',
  AM04: 'ruleProposal',
  AB05: 'ruleProposal',
  BE01: 'routeToAgent',
  DUPL: 'routeToAgent',
  MS03: 'routeToAgent',
  NARR: 'routeToAgent',
  RR04: 'routeToCompliance',
  SC_UNCONFIRMED: 'ruleProposal',
  SC_WRONG_NETWORK: 'routeToAgent',
  SC_ADDRESS_FLAGGED: 'routeToCompliance',
}

const ALL_REASON_CODES = [...REASON_CODES_BY_RAIL.sepa, ...REASON_CODES_BY_RAIL.stablecoin]

describe('every reason code', () => {
  it.each(ALL_REASON_CODES)('maps %s to exactly one expected outcome', (code) => {
    const outcome = evaluateRules(evidence(code))

    expect(outcome.type).toBe(EXPECTED_OUTCOME[code])

    if (outcome.type === 'ruleProposal') {
      expect(proposalSchema.parse(outcome.proposal)).toStrictEqual(outcome.proposal)
    }
  })
})

describe('properties', () => {
  const reasonCode = fc.constantFrom(...ALL_REASON_CODES)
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
          expect(EXPECTED_OUTCOME[code]).toBe('ruleProposal')
        }
      }),
    )
  })
})
