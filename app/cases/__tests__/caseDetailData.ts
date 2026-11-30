import { caseDetailSchema, type CaseDetail } from '../../../src/api-contract'

const CREATED_AT = '2026-03-02T10:00:00.000Z'

/** Parts of a case a test may change. Everything else is a plausible failed SEPA payment. */
export interface CaseDetailParts {
  readonly status?: string
  readonly route?: string
  readonly proposal?: unknown
  readonly proposalStatus?: string
  readonly policy?: unknown
  readonly approvals?: readonly unknown[]
  readonly approvalsRequired?: number
}

/**
 * A case detail as the API sends it (amounts as decimal strings), parsed with the shared schema so test data
 * that drifts from the contract fails here.
 * @param parts - what the test varies
 * @returns the parsed case detail
 */
export function buildCaseDetail(parts: CaseDetailParts = {}): CaseDetail {
  const route = parts.route ?? 'rules'

  const payment = {
    id: 'pay-1',
    rail: 'sepa',
    status: 'failed',
    amount: '31050',
    currency: 'EUR',
    debtor: { name: 'Acme GmbH', account: 'DE89370400440532013000' },
    creditor: { name: 'John Smith', account: 'FR1420041010050500013M02606' },
    remittanceText: 'Invoice 42',
    createdAt: CREATED_AT,
  }

  const summary = {
    id: 'case-1',
    paymentId: payment.id,
    reference: 'PAY-1',
    rail: 'sepa',
    amount: payment.amount,
    currency: 'EUR',
    reasonCode: 'AC04',
    route,
    status: parts.status ?? 'needs_review',
    createdAt: CREATED_AT,
  }

  const proposal = parts.proposal === undefined ? DEFAULT_PROPOSAL : parts.proposal

  return caseDetailSchema.parse({
    summary,
    evidence: {
      caseId: summary.id,
      route,
      payment,
      failureReasonCode: 'AC04',
      events: [{ id: 'evt-1', type: 'rejected', occurredAt: CREATED_AT, reasonCode: 'AC04' }],
      debtorAccount: { accountId: 'acme_gmbh_eur', holderName: 'Acme GmbH', currency: 'EUR' },
      priorPayments: [],
      customerMessages: [],
      caseHistory: [{ at: CREATED_AT, description: 'Case opened' }],
    },
    proposal:
      proposal === null
        ? null
        : {
            id: 'prop-1',
            caseId: summary.id,
            source: route,
            status: parts.proposalStatus ?? 'open',
            author: route,
            model: null,
            promptVersion: null,
            createdAt: CREATED_AT,
            proposal,
            approvals: parts.approvals ?? [],
            approvalsRequired: parts.approvalsRequired ?? 1,
          },
    ledgerPreview:
      proposal === null
        ? null
        : {
            entries: [
              { accountName: 'suspense_sepa', amount: '-31050', currency: 'EUR' },
              { accountName: 'acme_gmbh_eur', amount: '31050', currency: 'EUR' },
            ],
            policy: parts.policy ?? { type: 'policyAllowed', approvalsRequired: 1 },
          },
    auditTrail: [{ at: CREATED_AT, description: 'Case opened' }],
  })
}

const DEFAULT_PROPOSAL = {
  action: 'return_to_sender',
  params: {},
  confidence: 'high',
  reasoning: 'The beneficiary account is closed (AC04), so the funds go back to the sender.',
  evidenceRefs: ['event:1'],
}
