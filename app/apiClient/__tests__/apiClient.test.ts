import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import {
  caseIdSchema,
  proposalIdSchema,
  reversalRequestIdSchema,
  transactionIdSchema,
} from '../../../contract/ids/entityIds.types'
import { reversalRequestFixture } from '../../../contract/api/__tests__/reversalRequestFixture'
import { reversalRequestViewSchema } from '../../../contract/api/reversalApi.types'
import { CaseStatus } from '../../../contract/cases/case.enums'
import { proposalSchema } from '../../../contract/gateway/proposal.types'
import { buildCaseDetail } from '../../(signedIn)/cases/components/detail/caseDetailData'
import { describeError, isProposalChanged } from '../failedCall'
import { ApiError } from '../api.errors'
import { createApiClient, type FetchLike } from '../apiClient/apiClient'
import { settleCall } from '../settleCall'

interface SeenRequest {
  readonly url: string
  readonly method: string
  readonly cookie: string | null
  readonly body: unknown
}

const CASE_ID = caseIdSchema.parse('case-1')
const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
const REVERSAL_ID = reversalRequestIdSchema.parse('reversal-request-1')
const TRANSACTION_ID = transactionIdSchema.parse('txn-funding-1')

/** A mock `fetch` that answers every request with `respond` and records what it was asked. */
function mockFetch(respond: (url: string) => Response): { fetch: FetchLike; seen: SeenRequest[] } {
  const seen: SeenRequest[] = []

  const fetch: FetchLike = (url, init) => {
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined

    seen.push({ url, method: init.method ?? 'GET', cookie: new Headers(init.headers).get('cookie'), body })

    return Promise.resolve(respond(url))
  }

  return { fetch, seen }
}

const wireCaseDetail = (): unknown =>
  JSON.parse(
    JSON.stringify(buildCaseDetail(), (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value)),
  )

const wireReversal = (): unknown => z.encode(reversalRequestViewSchema, reversalRequestFixture())
const wireReversals = (): unknown => ({ requests: [wireReversal()] })

describe('createApiClient', () => {
  describe('when the API answers', () => {
    it('parses amounts from decimal strings into bigint', async () => {
      const { fetch } = mockFetch(() =>
        Response.json({
          cases: [
            {
              ...(wireCaseDetail() as { summary: object }).summary,
              amount: '31050',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 50,
          statusCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
          hiddenComplianceCount: 2,
        }),
      )

      const { cases, hiddenComplianceCount } = await createApiClient({ fetch, baseUrl: '' }).listCases({})

      expect(cases[0]?.amount).toBe(31050n)
      expect(typeof cases[0]?.amount).toBe('bigint')
      expect(hiddenComplianceCount).toBe(2)
    })

    it('sends each call to its route with its body and forwards the cookie', async () => {
      // GET and POST /api/ledger/reversals share a URL: the list answers first, then the new request.
      const reversalAnswers = [wireReversals(), wireReversal()]
      const { fetch, seen } = mockFetch((url) => {
        if (url.includes('/api/cases?'))
          return Response.json({
            cases: [],
            total: 0,
            page: 2,
            pageSize: 50,
            statusCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
            hiddenComplianceCount: 0,
          })

        if (url.includes('/overview'))
          return Response.json({
            suspense: [],
            caseCounts: { new: 1, processing: 0, needs_review: 0, awaiting_info: 0, escalated: 0, closed: 0 },
            complianceCaseCount: 0,
          })

        if (url.endsWith('/ledger/reversals')) return Response.json(reversalAnswers.shift())
        if (url.includes('/ledger/reversals/')) return Response.json(wireReversal())
        if (url.includes('/ledger/accounts')) return Response.json({ accounts: [] })
        if (url.includes('/ledger/transactions'))
          return Response.json({ transactions: [], total: 0, page: 1, pageSize: 50 })
        if (url.includes('/ledger/suspense-aging') || url.includes('/ledger/reconciliation'))
          return Response.json({ asOf: '2026-01-01T10:00:00.000Z', rails: [] })
        if (url.includes('/audit')) return Response.json({ rows: [], total: 0, page: 1, pageSize: 50 })
        if (url.includes('/demo/batch')) return Response.json({ batchId: 'b1', paymentsCreated: 30 })
        if (url.includes('/session')) return new Response(null, { status: 204 })

        return Response.json(wireCaseDetail())
      })

      const client = createApiClient({ fetch, baseUrl: 'http://api.test', cookie: 'session=abc' })

      const proposal = proposalSchema.parse({
        action: 'return_to_sender',
        params: {},
        confidence: 'high',
        reasoning: 'x',
        evidenceRefs: [],
      })

      await client.listCases({ status: CaseStatus.Closed, page: 2 })
      await client.approveCase(CASE_ID, { idempotencyKey: 'k1', proposalId: PROPOSAL_ID })
      await client.rejectCase(CASE_ID, { idempotencyKey: 'k2', proposalId: PROPOSAL_ID, note: 'wrong name' })
      await client.submitProposal(CASE_ID, { idempotencyKey: 'k3', replacesProposalId: PROPOSAL_ID, proposal })
      await client.replyToCase(CASE_ID, { idempotencyKey: 'k4', text: 'IBAN is DE00' })
      await client.getOverview()
      await client.getAccounts()
      await client.getTransactions({ caseId: CASE_ID })
      await client.getSuspenseAging()
      await client.getReconciliation()
      await client.getReversalRequests()
      await client.requestReversal({ idempotencyKey: 'k5', transactionId: TRANSACTION_ID, reason: 'wrong account' })
      await client.approveReversal(REVERSAL_ID, { idempotencyKey: 'k6' })
      await client.rejectReversal(REVERSAL_ID, { idempotencyKey: 'k7', note: 'right posting' })
      await client.getAudit({ decision: 'blocked' })
      await client.loadDemoBatch({ batchId: 'b1' })
      await client.logout()

      expect(seen.map((request) => `${request.method} ${request.url} ${request.cookie}`)).toStrictEqual([
        'GET http://api.test/api/cases?status=closed&page=2 session=abc',
        'POST http://api.test/api/cases/case-1/approve session=abc',
        'POST http://api.test/api/cases/case-1/reject session=abc',
        'POST http://api.test/api/cases/case-1/proposals session=abc',
        'POST http://api.test/api/cases/case-1/reply session=abc',
        'GET http://api.test/api/overview session=abc',
        'GET http://api.test/api/ledger/accounts session=abc',
        'GET http://api.test/api/ledger/transactions?caseId=case-1 session=abc',
        'GET http://api.test/api/ledger/suspense-aging session=abc',
        'GET http://api.test/api/ledger/reconciliation session=abc',
        'GET http://api.test/api/ledger/reversals session=abc',
        'POST http://api.test/api/ledger/reversals session=abc',
        'POST http://api.test/api/ledger/reversals/reversal-request-1/approve session=abc',
        'POST http://api.test/api/ledger/reversals/reversal-request-1/reject session=abc',
        'GET http://api.test/api/audit?decision=blocked session=abc',
        'POST http://api.test/api/demo/batch session=abc',
        'DELETE http://api.test/api/session session=abc',
      ])

      expect(seen.slice(1, 5).map((request) => request.body)).toStrictEqual([
        { idempotencyKey: 'k1', proposalId: PROPOSAL_ID },
        { idempotencyKey: 'k2', proposalId: PROPOSAL_ID, note: 'wrong name' },
        { idempotencyKey: 'k3', replacesProposalId: PROPOSAL_ID, proposal },
        { idempotencyKey: 'k4', text: 'IBAN is DE00' },
      ])
    })
  })

  describe('when the API answers with an error', () => {
    it('throws an ApiError with status, code and message from the body', async () => {
      const { fetch } = mockFetch(() =>
        Response.json({ error: { code: 'conflict', message: '50 cases are still new' } }, { status: 409 }),
      )

      const failure = createApiClient({ fetch, baseUrl: '' }).loadDemoBatch({})

      await expect(failure).rejects.toMatchObject({ status: 409, code: 'conflict', message: '50 cases are still new' })
      await expect(failure).rejects.toBeInstanceOf(ApiError)
    })

    it('throws an ApiError with a generic code when the body is not an error body', async () => {
      const { fetch } = mockFetch(() => new Response('oops', { status: 502 }))

      await expect(createApiClient({ fetch, baseUrl: '' }).getSession()).rejects.toMatchObject({
        status: 502,
        code: 'unknown_error',
      })
    })
  })

  describe('when the API answers with a body that breaks the contract', () => {
    it('rejects instead of returning unchecked data', async () => {
      const { fetch } = mockFetch(() => Response.json({ role: 'admin', displayName: 'X' }))

      await expect(createApiClient({ fetch, baseUrl: '' }).getSession()).rejects.toThrow()
    })
  })

  describe('when a request takes too long', () => {
    it('aborts it', async () => {
      const hangs = (_url: string, init: RequestInit): Promise<Response> =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted', { cause: init.signal?.reason })))
        })

      const client = createApiClient({ fetch: hangs, baseUrl: '', timeoutMs: 20 })

      await expect(client.getSession()).rejects.toMatchObject({ cause: { name: 'TimeoutError' } })
    })
  })
})

describe('describeError', () => {
  it('shows the API message and hides anything else', () => {
    expect(describeError(new ApiError(409, 'conflict', 'Already decided'))).toBe('Already decided')
    expect(describeError(new TypeError('secret detail'))).toBe('The request failed. Please try again.')
  })
})

describe('isProposalChanged', () => {
  it('recognises only the API refusal of a proposal that changed', () => {
    expect([
      isProposalChanged(new ApiError(409, 'proposal_changed', 'The proposal changed')),
      isProposalChanged(new ApiError(409, 'conflict', 'Already decided')),
      isProposalChanged(new TypeError('fetch failed')),
    ]).toStrictEqual([true, false, false])
  })
})

describe('settleCall', () => {
  it('turns a result into loaded data and a failure into the message to show', async () => {
    const loaded = await settleCall(() => Promise.resolve(42))
    const failed = await settleCall(() => Promise.reject(new ApiError(500, 'internal_error', 'Internal error')))

    expect([loaded, failed]).toStrictEqual([
      { type: 'loaded', value: 42 },
      { type: 'failed', message: 'Internal error' },
    ])
  })
})
