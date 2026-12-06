import { describe, expect, it } from 'vitest'

import { CUSTOMER_REPLY_DESCRIPTION, describeOpening, draftCase, withCustomerReply } from '../case-draft'
import { decideRoute } from '../../rules/evaluate-rules/evaluate-rules'
import { SAMPLE_SANCTIONS_LIST } from '../../screening/sanctions-list.consts'
import { SepaReasonCode } from '../../../contract/rails/reason-codes'
import { CaseRoute, CaseStatus } from '../../../contract/cases/case-enums.consts'
import {
  caseIdSchema,
  accountIdSchema,
  paymentIdSchema,
  railEventIdSchema,
} from '../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'

import type { Payment, PaymentEvent } from '../../../contract/payments/payment.types'
import type { CaseSource } from '../case-draft'

const OPENED_AT = new Date('2026-03-10T12:00:00.000Z')
const CASE_ID = caseIdSchema.parse('case-1')

function payment(creditorName: string): Payment {
  return {
    id: paymentIdSchema.parse('pay-1'),
    rail: RailName.Sepa,
    status: PaymentStatus.Failed,
    amount: toMinorUnits(10_000n),
    currency: 'EUR',
    debtor: { name: 'Anna Schmidt', account: 'DE89370400440532013000' },
    creditor: { name: creditorName, account: 'FR1420041010050500013M02606' },
    remittanceText: 'Invoice 42',
    createdAt: '2026-03-10T11:00:00.000Z',
  }
}

function event(id: string, type: PaymentEventType, reasonCode?: SepaReasonCode): PaymentEvent {
  return {
    id: railEventIdSchema.parse(id),
    type,
    ...(reasonCode === undefined ? {} : { reasonCode }),
    occurredAt: '2026-03-10T11:30:00.000Z',
  }
}

function source(creditorName: string, events: readonly PaymentEvent[]): CaseSource {
  return {
    caseId: CASE_ID,
    payment: payment(creditorName),
    events,
    debtorAccount: { accountId: accountIdSchema.parse('acme'), holderName: 'Acme', currency: 'EUR' },
    priorPayments: [],
  }
}

describe('draftCase', () => {
  describe('when a rule decides the failure', () => {
    it('starts new on the rules route with the failing event code in the evidence', () => {
      const events = [
        event('e1', PaymentEventType.Created),
        event('e2', PaymentEventType.Failed, SepaReasonCode.ClosedAccount),
      ]

      const draft = draftCase(source('Hans Becker', events), OPENED_AT, decideRoute)

      expect(draft.status).toBe(CaseStatus.New)

      expect(draft.evidence).toStrictEqual({
        caseId: CASE_ID,
        route: CaseRoute.Rules,
        payment: payment('Hans Becker'),
        failureReasonCode: SepaReasonCode.ClosedAccount,
        events,
        debtorAccount: { accountId: 'acme', holderName: 'Acme', currency: 'EUR' },
        priorPayments: [],
        customerMessages: [],
        caseHistory: [{ at: OPENED_AT.toISOString(), description: describeOpening(CaseRoute.Rules) }],
      })
    })
  })

  describe('when no rule covers the reason code', () => {
    it('starts new on the agent route', () => {
      const events = [event('e1', PaymentEventType.Rejected, SepaReasonCode.NameMismatch)]

      const draft = draftCase(source('Hans Becker', events), OPENED_AT, decideRoute)

      expect([draft.status, draft.evidence.route]).toStrictEqual([CaseStatus.New, CaseRoute.Agent])
    })
  })

  describe('when screening matches the creditor', () => {
    it('starts escalated on the compliance route', () => {
      const name = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const events = [event('e1', PaymentEventType.Failed, SepaReasonCode.ClosedAccount)]

      const draft = draftCase(source(name, events), OPENED_AT, decideRoute)

      expect([draft.status, draft.evidence.route]).toStrictEqual([CaseStatus.Escalated, CaseRoute.Compliance])
    })
  })

  describe('when the payment has no failure event with a code', () => {
    it('leaves the failure reason code out and routes to the agent', () => {
      const draft = draftCase(source('Hans Becker', [event('e1', PaymentEventType.Created)]), OPENED_AT, decideRoute)

      expect(draft.evidence).not.toHaveProperty('failureReasonCode')
      expect(draft.evidence.route).toBe(CaseRoute.Agent)
    })
  })
})

describe('withCustomerReply', () => {
  it('adds the reply as a customer message and a line of the case history', () => {
    const events = [event('e1', PaymentEventType.Failed, SepaReasonCode.IncorrectAccountNumber)]
    const { evidence } = draftCase(source('Hans Becker', events), OPENED_AT, decideRoute)
    const repliedAt = new Date('2026-03-11T09:00:00.000Z')

    expect(withCustomerReply(evidence, 'The IBAN is DE89', repliedAt)).toStrictEqual({
      ...evidence,
      customerMessages: [{ receivedAt: repliedAt.toISOString(), text: 'The IBAN is DE89' }],
      caseHistory: [...evidence.caseHistory, { at: repliedAt.toISOString(), description: CUSTOMER_REPLY_DESCRIPTION }],
    })
  })
})
