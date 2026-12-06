import { describe, expect, it, vi } from 'vitest'

import { ReversalService } from '../reversal.service'
import { mockService } from '../../__tests__/mock-app-services'
import { ConflictError, ForbiddenError, NotFoundError } from '../../../../contract/errors/app.errors'
import { MockLedgerReader } from '../../../testing/mocks/mock-ledger-reader'
import { ApprovalDecision } from '../../../../contract/gateway/proposal.types'
import { CaseRoute } from '../../../../contract/cases/case-enums.consts'
import { AccountKind, LedgerReason, ReversalRequestStatus } from '../../../../contract/ledger/ledger-enums.consts'
import {
  accountIdSchema,
  reversalRequestIdSchema,
  transactionIdSchema,
} from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'

import type { ReversalDeskService } from '../../../gateway/reversals/reversal-desk.service'
import type {
  ReversalRequestDetail,
  ReversalRequestRepository,
} from '../../../gateway/reversals/reversal-request.repository'
import type { Session } from '../../../../contract/auth/session.types'

const REQUEST_ID = reversalRequestIdSchema.parse('request-1')
const TRANSACTION_ID = transactionIdSchema.parse('tx-1')
const CUSTOMER = accountIdSchema.parse('acme_gmbh_eur')
const FUNDING = accountIdSchema.parse('funding_sepa')
const OPS: Session = { role: 'ops', displayName: 'Ana' }
const COMPLIANCE: Session = { role: 'compliance', displayName: 'Dana' }
const AT = new Date('2026-01-01T09:00:00.000Z')

const DETAIL: ReversalRequestDetail = {
  id: REQUEST_ID,
  idempotencyKey: 'key-1',
  transactionId: TRANSACTION_ID,
  requestedBy: 'Ana',
  reason: 'Wrong account',
  status: ReversalRequestStatus.Open,
  reversalId: null,
  createdAt: AT,
  decisions: [{ reviewer: 'Ben', decision: ApprovalDecision.Approve, note: 'ok', at: AT }],
  transactionReason: LedgerReason.Funding,
  caseId: null,
  entries: [
    { accountId: FUNDING, amount: toMinorUnits(-500n), currency: Currency.Eur },
    { accountId: CUSTOMER, amount: toMinorUnits(500n), currency: Currency.Eur },
  ],
}

function setup(desk: Partial<ReversalDeskService> = {}) {
  const requests = mockService<ReversalRequestRepository>({
    listOpen: vi.fn(() => Promise.resolve([DETAIL])),
    findDetail: vi.fn(() => Promise.resolve(DETAIL)),
  })
  const accounts = new MockLedgerReader()

  accounts.listAccounts.mockResolvedValue([
    { id: CUSTOMER, name: 'acme_gmbh_eur', kind: AccountKind.Customer, currency: Currency.Eur },
  ])

  return {
    requests,
    service: new ReversalService({ desk: mockService<ReversalDeskService>(desk), requests, accounts }),
  }
}

describe('ReversalService', () => {
  describe('list', () => {
    it('shows the entries the reversal posts and hides compliance case postings from ops only', async () => {
      const { requests, service } = setup()

      const listed = await service.list(OPS)
      await service.list(COMPLIANCE)

      expect(listed).toStrictEqual({
        requests: [
          {
            id: REQUEST_ID,
            transactionId: TRANSACTION_ID,
            transactionReason: LedgerReason.Funding,
            caseId: null,
            requestedBy: 'Ana',
            reason: 'Wrong account',
            status: ReversalRequestStatus.Open,
            createdAt: AT.toISOString(),
            entries: [
              { accountName: 'funding_sepa', amount: 500n, currency: Currency.Eur },
              { accountName: 'acme_gmbh_eur', amount: -500n, currency: Currency.Eur },
            ],
            approvalsRequired: 2,
            decisions: [{ reviewer: 'Ben', decision: ApprovalDecision.Approve, note: 'ok', at: AT.toISOString() }],
            reversalId: null,
          },
        ],
      })
      expect(vi.mocked(requests.listOpen).mock.calls).toStrictEqual([[{ excludeRoute: CaseRoute.Compliance }], [{}]])
    })

    it('reads no accounts when nothing is open', async () => {
      const { requests, service } = setup()

      vi.mocked(requests.listOpen).mockResolvedValue([])

      expect(await service.list(OPS)).toStrictEqual({ requests: [] })
    })
  })

  describe('request', () => {
    const input = { idempotencyKey: 'key-1', transactionId: TRANSACTION_ID, reason: 'Wrong account' }

    it('passes the signed-in user as requester and answers with the request', async () => {
      const request = vi.fn<ReversalDeskService['request']>(() =>
        Promise.resolve({ type: 'reversalRequested', requestId: REQUEST_ID }),
      )
      const { service } = setup({ request })

      expect((await service.request(OPS, input)).id).toBe(REQUEST_ID)
      expect(request).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        requester: { type: 'userActor', name: 'Ana', role: 'ops' },
        reason: 'Wrong account',
        idempotencyKey: 'key-1',
      })
    })

    it('turns a refusal into a conflict', async () => {
      const { service } = setup({
        request: () =>
          Promise.resolve({ type: 'reversalRefused', code: 'already_reversed', reason: 'The transaction is reversed' }),
      })

      await expect(service.request(OPS, input)).rejects.toThrow(new ConflictError('The transaction is reversed'))
    })
  })

  describe('approve', () => {
    it.each(['reversalApprovalRecorded', 'reversalDecisionReplayed'] as const)(
      'answers %s with the request',
      async (type) => {
        const approve = vi.fn<ReversalDeskService['approve']>(() =>
          Promise.resolve(
            type === 'reversalApprovalRecorded'
              ? { type, requestId: REQUEST_ID, approvals: 1, approvalsRequired: 2 }
              : { type, requestId: REQUEST_ID },
          ),
        )
        const { service } = setup({ approve })

        expect((await service.approve(REQUEST_ID, OPS, { note: 'ok' })).id).toBe(REQUEST_ID)
        expect(approve).toHaveBeenCalledWith({
          requestId: REQUEST_ID,
          reviewer: { type: 'userActor', name: 'Ana', role: 'ops' },
          note: 'ok',
        })
      },
    )

    it('answers a posted reversal with the request', async () => {
      const { service } = setup({
        approve: () => Promise.resolve({ type: 'reversalPosted', requestId: REQUEST_ID, reversalId: TRANSACTION_ID }),
      })

      expect((await service.approve(REQUEST_ID, OPS, {})).id).toBe(REQUEST_ID)
    })

    it('forbids the requester and conflicts on an invalidated request', async () => {
      const forbidden = setup({
        approve: () =>
          Promise.resolve({ type: 'reversalRefused', code: 'requester_cannot_approve', reason: 'Not the requester' }),
      })
      const invalidated = setup({
        approve: () => Promise.resolve({ type: 'reversalInvalidated', requestId: REQUEST_ID, reason: 'Spent' }),
      })

      await expect(forbidden.service.approve(REQUEST_ID, OPS, {})).rejects.toThrow(ForbiddenError)
      await expect(invalidated.service.approve(REQUEST_ID, OPS, {})).rejects.toThrow(
        new ConflictError('The reversal is no longer allowed and the request was closed: Spent'),
      )
    })
  })

  describe('reject', () => {
    it('rejects with the note and answers with the request', async () => {
      const reject = vi.fn<ReversalDeskService['reject']>(() =>
        Promise.resolve({ type: 'reversalRejected', requestId: REQUEST_ID }),
      )
      const { service } = setup({ reject })

      expect((await service.reject(REQUEST_ID, COMPLIANCE, { note: 'Right posting' })).status).toBe('open')
      expect(reject).toHaveBeenCalledWith({
        requestId: REQUEST_ID,
        reviewer: { type: 'userActor', name: 'Dana', role: 'compliance' },
        note: 'Right posting',
      })
    })

    it('reports a request that disappeared as not found', async () => {
      const { requests, service } = setup({
        reject: () => Promise.resolve({ type: 'reversalRejected', requestId: REQUEST_ID }),
      })

      vi.mocked(requests.findDetail).mockResolvedValue(undefined)

      await expect(service.reject(REQUEST_ID, OPS, { note: 'No' })).rejects.toThrow(NotFoundError)
    })
  })
})
