import { vi } from 'vitest'

import { SESSION_COOKIE_NAME, signSession } from '../../auth/session-cookie'
import { createLogger } from '../../logger/logger'
import { evidenceFixture } from '../../gateway/__tests__/evidence-fixture'
import { evalRunFixture } from '../../../contract/api/__tests__/eval-run-fixture'
import { reversalRequestFixture } from '../../../contract/api/__tests__/reversal-request-fixture'
import { CaseRoute, CaseStatus } from '../../../contract/cases/case-enums.consts'
import { caseIdSchema, paymentIdSchema } from '../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { Role } from '../../../contract/auth/session.types'

import type { PaymentRecord } from '../../payments/payment-record.types'
import type { PaymentService } from '../../payments/creation/payment.service'
import type { CaseDetail } from '../../../contract/api/case-detail-api.types'
import type { CaseSummary } from '../../../contract/api/case-list-api.types'
import type { AppServices } from '../create-app'
import type { AuditViewService } from '../audit/audit-view.service'
import type { CaseActionService } from '../cases/case-action.service'
import type { CaseQueryService } from '../cases/case-query.service'
import type { DemoBatchService } from '../demo/demo-batch.service'
import type { EvalService } from '../evals/eval.service'
import type { LedgerReconciliationService } from '../ledger/ledger-reconciliation.service'
import type { LedgerViewService } from '../ledger/ledger-view.service'
import type { OverviewService } from '../overview/overview.service'
import type { ReversalService } from '../ledger/reversal.service'

export const SESSION_SECRET = 'x'.repeat(32)
export const CASE_ID = caseIdSchema.parse('case-1')
export const PAYMENT_ID = paymentIdSchema.parse('payment-1')

/** A case summary with the values of `evidenceFixture`. */
export function caseSummary(overrides: Partial<CaseSummary> = {}): CaseSummary {
  return {
    id: CASE_ID,
    paymentId: PAYMENT_ID,
    reference: 'PAY-PAYMENT-',
    rail: RailName.Sepa,
    amount: toMinorUnits(10_000n),
    currency: 'EUR',
    reasonCode: 'AC04',
    route: CaseRoute.Rules,
    status: CaseStatus.NeedsReview,
    createdAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  }
}

/** A case waiting for approval, without a proposal. */
export function caseDetail(): CaseDetail {
  return {
    summary: caseSummary(),
    evidence: evidenceFixture(),
    proposal: null,
    ledgerPreview: null,
    reviewerActions: ['return_to_sender', 'resend_corrected', 'request_info'],
    screeningMatch: null,
    auditTrail: [
      {
        at: '2026-01-01T10:00:00.000Z',
        actor: 'system',
        event: 'case_opened',
        action: null,
        decision: 'allowed',
        reason: 'Case opened',
      },
    ],
    escalation: null,
  }
}

/** A payment as the service returns it. */
export function paymentRecord(): PaymentRecord {
  const { payment, debtorAccount } = evidenceFixture()

  return {
    ...payment,
    status: PaymentStatus.Submitted,
    idempotencyKey: 'key-1',
    debitAccountId: debtorAccount.accountId,
  }
}

/**
 * A mock of a service class with only the methods a test drives. The classes have private members, which no object
 * literal can match, so the mock is cast: the methods it has are still checked against the class, and a method the
 * code calls but the mock lacks fails the test.
 */
export function mockService<T>(methods: Partial<T>): T {
  return methods as T
}

/** App services whose every call is a `vi.fn` that returns a fixture. Pass overrides for the services a test drives. */
export function mockAppServices(overrides: Partial<AppServices> = {}): AppServices {
  return {
    logger: createLogger('silent'),
    auth: { sessionSecret: SESSION_SECRET, secureCookie: false },
    checkReady: vi.fn(() => Promise.resolve()),
    overview: mockService<OverviewService>({
      overview: vi.fn(() =>
        Promise.resolve({
          suspense: [{ rail: RailName.Sepa, currency: 'EUR' as const, balance: toMinorUnits(0n) }],
          caseCounts: {
            [CaseStatus.New]: 0,
            [CaseStatus.Processing]: 0,
            [CaseStatus.NeedsReview]: 1,
            [CaseStatus.AwaitingInfo]: 0,
            [CaseStatus.Escalated]: 0,
            [CaseStatus.Closed]: 0,
          },
          complianceCaseCount: 0,
        }),
      ),
    }),
    cases: mockService<CaseQueryService>({
      list: vi.fn(() =>
        Promise.resolve({
          cases: [caseSummary()],
          total: 1,
          page: 1,
          pageSize: 50,
          statusCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
          hiddenComplianceCount: 0,
        }),
      ),
      detail: vi.fn(() => Promise.resolve(caseDetail())),
    }),
    caseActions: mockService<CaseActionService>({
      approve: vi.fn(() => Promise.resolve(caseDetail())),
      reject: vi.fn(() => Promise.resolve(caseDetail())),
      submitProposal: vi.fn(() => Promise.resolve(caseDetail())),
      reply: vi.fn(() => Promise.resolve(caseDetail())),
    }),
    payments: mockService<PaymentService>({
      createPaymentOutcome: vi.fn(() => Promise.resolve({ payment: paymentRecord(), created: true })),
    }),
    ledger: mockService<LedgerViewService>({
      accounts: vi.fn(() => Promise.resolve({ accounts: [] })),
      transactions: vi.fn(() => Promise.resolve({ transactions: [], total: 0, page: 1, pageSize: 50 })),
    }),
    reconciliation: mockService<LedgerReconciliationService>({
      suspenseAging: vi.fn(() => Promise.resolve({ asOf: '2026-01-01T10:00:00.000Z', rails: [] })),
      reconciliation: vi.fn(() => Promise.resolve({ asOf: '2026-01-01T10:00:00.000Z', rails: [] })),
    }),
    reversals: mockService<ReversalService>({
      list: vi.fn(() => Promise.resolve({ requests: [reversalRequestFixture()] })),
      request: vi.fn(() => Promise.resolve(reversalRequestFixture())),
      approve: vi.fn(() => Promise.resolve(reversalRequestFixture())),
      reject: vi.fn(() => Promise.resolve(reversalRequestFixture())),
    }),
    audit: mockService<AuditViewService>({
      list: vi.fn(() => Promise.resolve({ rows: [], total: 0, page: 1, pageSize: 50 })),
    }),
    demo: mockService<DemoBatchService>({
      loadBatch: vi.fn(() => Promise.resolve({ batchId: 'batch-1', paymentsCreated: 30 })),
    }),
    evals: mockService<EvalService>({
      latest: vi.fn(() =>
        Promise.resolve({
          latestRun: evalRunFixture(),
          injectedRun: null,
          realRun: null,
          hardRun: null,
          realHardRun: null,
        }),
      ),
      runMock: vi.fn(() => Promise.resolve(evalRunFixture())),
    }),
    ...overrides,
  }
}

/** The `Cookie` header of a signed-in user. */
export function sessionCookie(role: Role = Role.Ops, displayName = 'Ada'): string {
  return `${SESSION_COOKIE_NAME}=${signSession({ role, displayName }, SESSION_SECRET)}`
}
