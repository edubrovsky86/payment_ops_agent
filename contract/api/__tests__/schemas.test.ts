import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { submitProposalRequestSchema } from '../caseActionApi.types'
import { caseDetailSchema } from '../caseDetailApi.types'
import { caseListResponseSchema } from '../caseListApi.types'
import { overviewResponseSchema } from '../overviewApi.types'
import { CaseRoute, CaseStatus, FixAction } from '../../cases/case.enums'
import { Confidence, proposalSchema } from '../../gateway/proposal.types'
import { PaymentStatus } from '../../payments/payment.types'
import { RailName } from '../../rails/railTypes'
import { evidenceBundleSchema } from '../../cases/evidenceBundle.types'

const AT = '2026-01-01T10:00:00.000Z'

const payment = {
  id: 'p1',
  rail: RailName.Sepa,
  status: PaymentStatus.Failed,
  amount: '120050',
  currency: 'EUR',
  debtor: { name: 'Ada Lovelace', account: 'DE89370400440532013000' },
  creditor: { name: 'Bob Smith', account: 'FR1420041010050500013M02606' },
  remittanceText: 'Invoice 42',
  createdAt: AT,
}

const evidence = {
  caseId: 'c1',
  route: CaseRoute.Rules,
  payment,
  events: [{ id: 'e1', type: 'rejected', reasonCode: 'AC04', occurredAt: AT }],
  debtorAccount: { accountId: 'a1', holderName: 'Ada Lovelace', currency: 'EUR' },
  priorPayments: [],
  customerMessages: [{ receivedAt: AT, text: 'Please retry' }],
  caseHistory: [{ at: AT, description: 'Case opened' }],
}

const proposal = {
  action: FixAction.ReturnToSender,
  params: {},
  confidence: Confidence.High,
  reasoning: 'Closed account',
  evidenceRefs: ['e1'],
}

const summary = {
  id: 'c1',
  paymentId: 'p1',
  reference: 'PAY-1',
  rail: RailName.Sepa,
  amount: '120050',
  currency: 'EUR',
  reasonCode: 'AC04',
  route: CaseRoute.Rules,
  status: CaseStatus.NeedsReview,
  createdAt: AT,
}

describe('proposalSchema', () => {
  describe('when the proposal is valid', () => {
    it('parses every action with its own params', () => {
      const resend = { ...proposal, action: FixAction.ResendCorrected, params: { creditorName: 'Bob Smyth' } }
      const request = { ...proposal, action: FixAction.RequestInfo, params: { message: 'New IBAN please?' } }
      const escalate = { ...proposal, action: FixAction.Escalate, params: { reason: 'Unclear' } }

      expect([proposal, resend, request, escalate].map((p) => proposalSchema.parse(p))).toStrictEqual([
        proposal,
        resend,
        request,
        escalate,
      ])
    })
  })

  describe('when the proposal is invalid', () => {
    it('rejects an unknown action, extra params and an empty resend', () => {
      expect(proposalSchema.safeParse({ ...proposal, action: 'refund_everything' }).success).toBe(false)
      expect(proposalSchema.safeParse({ ...proposal, params: { amount: '5' } }).success).toBe(false)

      expect(proposalSchema.safeParse({ ...proposal, action: FixAction.ResendCorrected, params: {} }).success).toBe(
        false,
      )
    })

    it('rejects missing reasoning and a request_info without a message', () => {
      expect(proposalSchema.safeParse({ ...proposal, reasoning: '' }).success).toBe(false)
      expect(proposalSchema.safeParse({ ...proposal, action: FixAction.RequestInfo, params: {} }).success).toBe(false)
    })
  })
})

describe('evidenceBundleSchema', () => {
  it('parses amounts to bigint and encodes them back to the same JSON', () => {
    const parsed = evidenceBundleSchema.parse(evidence)

    expect(parsed.payment.amount).toBe(120_050n)
    expect(z.encode(evidenceBundleSchema, parsed)).toStrictEqual(evidence)
  })

  it('rejects a payment amount that is not a string of digits', () => {
    expect(evidenceBundleSchema.safeParse({ ...evidence, payment: { ...payment, amount: 1200.5 } }).success).toBe(false)
  })
})

describe('api schemas', () => {
  it('parses a case list, a case detail and an overview with string amounts', () => {
    const detail = {
      summary,
      evidence,
      proposal: {
        id: 'pr1',
        caseId: 'c1',
        source: 'rules',
        status: 'open',
        author: 'rules',
        model: null,
        promptVersion: null,
        createdAt: AT,
        proposal,
        approvals: [],
        approvalsRequired: 1,
      },
      ledgerPreview: {
        entries: [
          { accountId: 'suspense_sepa', accountName: 'suspense_sepa', amount: '-120050', currency: 'EUR' },
          { accountId: 'customer_1', accountName: 'customer_1', amount: '120050', currency: 'EUR' },
        ],
        policy: { type: 'policyAllowed', approvalsRequired: 1 },
      },
      reviewerActions: ['return_to_sender', 'resend_corrected', 'request_info'],
      screeningMatch: null,
      auditTrail: [
        {
          at: AT,
          actor: 'rules',
          event: 'proposal_submitted',
          action: 'return_to_sender',
          decision: 'allowed',
          reason: 'Rule proposed',
        },
      ],
      escalation: null,
    }

    const overview = {
      suspense: [{ rail: RailName.Sepa, currency: 'EUR', balance: '1243000' }],
      caseCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
      complianceCaseCount: 0,
    }

    expect(
      caseListResponseSchema.parse({
        cases: [summary],
        total: 1,
        page: 1,
        pageSize: 50,
        statusCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
        hiddenComplianceCount: 2,
      }).cases[0]?.amount,
    ).toBe(120_050n)
    expect(z.encode(caseDetailSchema, caseDetailSchema.parse(detail))).toStrictEqual(detail)
    expect(overviewResponseSchema.parse(overview).suspense[0]?.balance).toBe(1_243_000n)
  })

  it('requires an idempotency key, the proposal the edit replaces (or null) and a valid proposal', () => {
    const parses = (body: object): boolean => submitProposalRequestSchema.safeParse(body).success

    expect({
      noKey: parses({ replacesProposalId: null, proposal }),
      noReplaces: parses({ idempotencyKey: 'k', proposal }),
      replacesNone: parses({ idempotencyKey: 'k', replacesProposalId: null, proposal }),
      replacesOne: parses({ idempotencyKey: 'k', replacesProposalId: 'proposal-1', proposal }),
    }).toStrictEqual({ noKey: false, noReplaces: false, replacesNone: true, replacesOne: true })
  })

  it('rejects a case count object that misses a status', () => {
    const overview = { suspense: [], caseCounts: { new: 1 }, complianceCaseCount: 0 }

    expect(overviewResponseSchema.safeParse(overview).success).toBe(false)
  })
})

describe('customer reply and proposal request schemas', () => {
  it('requires an idempotency key and non-blank reply text', async () => {
    const { customerReplyRequestSchema } = await import('../caseActionApi.types')

    expect(customerReplyRequestSchema.safeParse({ idempotencyKey: 'k', text: 'My new IBAN is ...' }).success).toBe(true)
    expect(customerReplyRequestSchema.safeParse({ idempotencyKey: 'k', text: '  ' }).success).toBe(false)
    expect(customerReplyRequestSchema.safeParse({ text: 'hi' }).success).toBe(false)
  })
})
