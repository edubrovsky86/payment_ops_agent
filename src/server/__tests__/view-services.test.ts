import { describe, expect, it } from 'vitest'

import { AuditViewService } from '../audit/audit-view.service'
import { LedgerViewService } from '../ledger/ledger-view.service'
import { OverviewService } from '../overview/overview.service'
import { toCaseSummary } from '../cases/case-query.service'
import { evidenceFixture } from '../../gateway/__tests__/evidence-fixture'
import { NotFoundError } from '../../../contract/errors/app.errors'
import { MockCaseStore } from '../../testing/mocks/mock-case-store'
import { MockCaseViewReader } from '../cases/__tests__/mock-case-view-reader'
import { MockLedgerReader } from '../../testing/mocks/mock-ledger-reader'
import {
  caseIdSchema,
  accountIdSchema,
  paymentIdSchema,
  transactionIdSchema,
} from '../../../contract/ids/entity-ids.types'
import { CaseRoute, CaseStatus } from '../../../contract/cases/case-enums.consts'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { CaseRecord } from '../../cases/case-store.types'
import type { CaseId } from '../../../contract/ids/entity-ids.types'
import type { LedgerAccount, LedgerTransaction } from '../../ledger/ledger.types'

const OPS = { role: 'ops', displayName: 'Ada' } as const
const COMPLIANCE = { role: 'compliance', displayName: 'Dana' } as const
const SUSPENSE = accountIdSchema.parse('suspense_sepa')
const CUSTOMER = accountIdSchema.parse('acme')

const ACCOUNTS: readonly LedgerAccount[] = [
  { id: SUSPENSE, name: 'suspense_sepa', kind: AccountKind.System, currency: 'EUR' },
  { id: CUSTOMER, name: 'Acme', kind: AccountKind.Customer, currency: 'EUR' },
]

function caseRecord(): CaseRecord {
  return {
    id: caseIdSchema.parse('case-1'),
    paymentId: paymentIdSchema.parse('abcdef123456'),
    status: CaseStatus.NeedsReview,
    route: CaseRoute.Rules,
    evidence: { ...evidenceFixture(), failureReasonCode: 'AC04' },
    attempts: 1,
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    updatedAt: new Date('2026-01-01T10:00:00.000Z'),
  }
}

describe('toCaseSummary', () => {
  it('builds the queue row from the case record', () => {
    const record = caseRecord()

    expect(toCaseSummary(record)).toStrictEqual({
      id: 'case-1',
      paymentId: 'abcdef123456',
      reference: 'PAY-ABCDEF12',
      rail: 'sepa',
      amount: 10_000n,
      currency: 'EUR',
      reasonCode: 'AC04',
      route: 'rules',
      status: 'needs_review',
      createdAt: '2026-01-01T10:00:00.000Z',
    })
  })
})

describe('OverviewService', () => {
  describe('overview', () => {
    function build(): { service: OverviewService; countByStatus: MockCaseStore['countByStatus'] } {
      const cases = new MockCaseStore()
      const countByStatus = cases.countByStatus.mockResolvedValue({
        new: 1,
        processing: 0,
        needs_review: 2,
        awaiting_info: 0,
        escalated: 3,
        closed: 4,
      })
      cases.countByRoute.mockResolvedValue(3)

      const ledger = new MockLedgerReader()
      ledger.getAccountByName.mockImplementation((name) =>
        Promise.resolve({
          ...ACCOUNTS[0]!,
          name,
          id: accountIdSchema.parse(name),
          currency: name.endsWith('sepa') ? 'EUR' : 'USDC',
        }),
      )
      ledger.getBalance.mockImplementation((id) =>
        Promise.resolve({
          amount: toMinorUnits(id.endsWith('sepa') ? 500n : 7n),
          currency: id.endsWith('sepa') ? 'EUR' : 'USDC',
        }),
      )

      return { service: new OverviewService(cases, ledger), countByStatus }
    }

    it('reports suspense per rail and all counts to compliance', async () => {
      const { service, countByStatus } = build()

      const overview = await service.overview(COMPLIANCE)

      expect(overview).toStrictEqual({
        suspense: [
          { rail: 'sepa', currency: 'EUR', balance: 500n },
          { rail: 'stablecoin', currency: 'USDC', balance: 7n },
        ],
        caseCounts: { new: 1, processing: 0, needs_review: 2, awaiting_info: 0, escalated: 3, closed: 4 },
        complianceCaseCount: 3,
      })

      expect(countByStatus).toHaveBeenCalledWith({})
    })

    it('leaves compliance cases out of the counts for ops', async () => {
      const { service, countByStatus } = build()

      await service.overview(OPS)

      expect(countByStatus).toHaveBeenCalledWith({ excludeRoute: 'compliance' })
    })
  })
})

describe('LedgerViewService', () => {
  const tx = (id: string, caseId: string | undefined): LedgerTransaction => ({
    id: transactionIdSchema.parse(id),
    idempotencyKey: id,
    reason: LedgerReason.FixReturnToSender,
    reversesId: null,
    reference: caseId === undefined ? {} : { caseId: caseIdSchema.parse(caseId) },
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    entries: [
      { accountId: SUSPENSE, amount: toMinorUnits(-100n), currency: 'EUR' },
      { accountId: CUSTOMER, amount: toMinorUnits(100n), currency: 'EUR' },
    ],
  })

  const ledger = new MockLedgerReader()
  ledger.listAccounts.mockResolvedValue(ACCOUNTS)
  ledger.getBalance.mockImplementation((id) =>
    Promise.resolve({ amount: toMinorUnits(id === SUSPENSE ? 100n : 0n), currency: 'EUR' }),
  )
  const listTransactions = ledger.listTransactions.mockResolvedValue([tx('tx-1', 'case-1'), tx('tx-2', undefined)])
  ledger.countTransactions.mockResolvedValue(2)

  const cases = new MockCaseStore()
  cases.findCase.mockImplementation((caseId: CaseId) =>
    Promise.resolve(
      caseId === 'hidden'
        ? { ...caseRecord(), route: CaseRoute.Compliance }
        : caseId === 'missing'
          ? undefined
          : caseRecord(),
    ),
  )

  const service = new LedgerViewService(ledger, cases)

  describe('accounts', () => {
    it('lists every account with its balance', async () => {
      expect(await service.accounts()).toStrictEqual({
        accounts: [
          { id: SUSPENSE, name: 'suspense_sepa', kind: 'system', currency: 'EUR', balance: 100n },
          { id: CUSTOMER, name: 'Acme', kind: 'customer', currency: 'EUR', balance: 0n },
        ],
      })
    })
  })

  describe('transactions', () => {
    it('names the accounts of each entry, links the case and hides compliance postings from ops', async () => {
      const { transactions } = await service.transactions({}, OPS)

      expect(
        transactions.map((view) => [view.id, view.caseId, view.entries.map((entry) => entry.accountName)]),
      ).toStrictEqual([
        ['tx-1', 'case-1', ['suspense_sepa', 'Acme']],
        ['tx-2', null, ['suspense_sepa', 'Acme']],
      ])

      expect(listTransactions).toHaveBeenLastCalledWith({ limit: 50, offset: 0, excludeCaseRoute: 'compliance' })
      expect(ledger.countTransactions).toHaveBeenLastCalledWith({ excludeCaseRoute: 'compliance' })
    })

    it('asks the ledger for one case and hides nothing from compliance', async () => {
      await service.transactions({ caseId: caseIdSchema.parse('case-1') }, COMPLIANCE)

      expect(listTransactions).toHaveBeenLastCalledWith({ limit: 50, offset: 0, caseId: 'case-1' })
    })

    it('pages: page 3 skips the first 100, and says how many there are', async () => {
      const result = await service.transactions({ page: 3 }, COMPLIANCE)

      expect({ total: result.total, page: result.page, pageSize: result.pageSize }).toStrictEqual({
        total: 2,
        page: 3,
        pageSize: 50,
      })
      expect(listTransactions).toHaveBeenLastCalledWith({ limit: 50, offset: 100 })
    })

    it.each(['hidden', 'missing'])('is not found for the %s case seen by ops', async (caseId) => {
      await expect(service.transactions({ caseId: caseIdSchema.parse(caseId) }, OPS)).rejects.toThrow(NotFoundError)
    })
  })
})

describe('AuditViewService', () => {
  describe('list', () => {
    it('maps the rows with who acted and the payment, and leaves compliance cases out for ops', async () => {
      const views = new MockCaseViewReader()
      const listAudit = views.listAudit.mockResolvedValue([
        {
          id: 'a1',
          at: new Date('2026-01-01T10:00:00.000Z'),
          caseId: caseIdSchema.parse('case-1'),
          actor: 'agent',
          event: 'proposal_submitted',
          action: 'return_to_sender' as const,
          decision: 'allowed' as const,
          reason: 'within limit',
          reference: null,
          paymentId: paymentIdSchema.parse('582bcc0d-b840-4a3a-8c5a-7eefe3c596a8'),
        },
      ])
      views.countAudit.mockResolvedValue(1)

      const result = await new AuditViewService(views).list({ decision: 'allowed' }, OPS)

      expect(result).toStrictEqual({
        rows: [
          {
            id: 'a1',
            at: '2026-01-01T10:00:00.000Z',
            caseId: 'case-1',
            paymentReference: 'PAY-582BCC0D',
            actor: 'agent',
            reference: null,
            event: 'proposal_submitted',
            action: 'return_to_sender',
            decision: 'allowed',
            reason: 'within limit',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      })

      expect(listAudit).toHaveBeenCalledWith(
        { decision: 'allowed', excludeRoute: 'compliance' },
        { limit: 50, offset: 0 },
      )
    })

    it('pages without a route filter for compliance', async () => {
      const views = new MockCaseViewReader()
      const listAudit = views.listAudit.mockResolvedValue([])
      views.countAudit.mockResolvedValue(0)

      await new AuditViewService(views).list({ page: 3 }, COMPLIANCE)

      expect(listAudit).toHaveBeenCalledWith({}, { limit: 50, offset: 100 })
    })
  })
})
