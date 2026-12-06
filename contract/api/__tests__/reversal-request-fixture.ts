import { ApprovalDecision } from '../../gateway/proposal.types'
import { LedgerReason, ReversalRequestStatus } from '../../ledger/ledger-enums.consts'
import { reversalRequestIdSchema, transactionIdSchema } from '../../ids/entity-ids.types'
import { Currency } from '../../money/currency'
import { toMinorUnits } from '../../money/minor-units'

import type { ReversalDecisionView, ReversalRequestView } from '../reversal-api.types'

/** An open request to reverse a mistaken opening balance of 1,200.50 EUR, with no approval yet. */
export function reversalRequestFixture(overrides: Partial<ReversalRequestView> = {}): ReversalRequestView {
  return {
    id: reversalRequestIdSchema.parse('reversal-request-1'),
    transactionId: transactionIdSchema.parse('txn-funding-1'),
    transactionReason: LedgerReason.Funding,
    caseId: null,
    requestedBy: 'Ana',
    reason: 'Funded the wrong customer account',
    status: ReversalRequestStatus.Open,
    createdAt: '2026-01-01T09:00:00.000Z',
    entries: [
      { accountName: 'acme_gmbh_eur', amount: toMinorUnits(-120_050n), currency: Currency.Eur },
      { accountName: 'funding_sepa', amount: toMinorUnits(120_050n), currency: Currency.Eur },
    ],
    approvalsRequired: 2,
    decisions: [],
    reversalId: null,
    ...overrides,
  }
}

/** An approval by `reviewer`, with an optional note. */
export function reversalApprovalFixture(reviewer: string, note: string | null = null): ReversalDecisionView {
  return { reviewer, decision: ApprovalDecision.Approve, note, at: '2026-01-01T09:30:00.000Z' }
}
