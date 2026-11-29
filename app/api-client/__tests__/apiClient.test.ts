import { describe, expect, it } from 'vitest'

import { caseIdSchema, CaseStatus, RailName } from '../../../src/types'
import { ApiError, describeError } from '../ApiError'
import { createApiClient } from '../apiClient'
import { createFixtureApiClient } from '../fixtureApiClient'

const missingCaseId = caseIdSchema.parse('case-0')

describe('createApiClient', () => {
  describe('with fixtures', () => {
    it('parses amounts from decimal strings into bigint', async () => {
      const { cases, hiddenComplianceCount } = await createFixtureApiClient().listCases({})
      const sepa = cases.find((row) => row.reference === 'PAY-1043')
      expect(sepa?.amount).toBe(31050n)
      expect(typeof sepa?.amount).toBe('bigint')
      expect(hiddenComplianceCount).toBe(2)
    })

    it('filters the queue', async () => {
      const { cases } = await createFixtureApiClient().listCases({
        status: CaseStatus.NeedsReview,
        rail: RailName.Sepa,
      })
      expect(cases.map((row) => row.reference)).toEqual(['PAY-1042', 'PAY-1043'])
    })

    it('returns a case with its proposal and ledger preview', async () => {
      const detail = await createFixtureApiClient().getCase(caseIdSchema.parse('case-1043'))
      expect(detail.proposal?.proposal.action).toBe('resend_corrected')
      expect(detail.ledgerPreview?.entries.map((entry) => entry.amount)).toEqual([-31050n, 31050n])
    })

    it('records a decision on a case', async () => {
      const client = createFixtureApiClient()
      const id = caseIdSchema.parse('case-1043')
      const approved = await client.approveCase(id, { idempotencyKey: 'k1' })
      const rejected = await client.rejectCase(id, { idempotencyKey: 'k2', note: 'wrong name' })
      expect([approved.summary.status, rejected.summary.status]).toEqual([CaseStatus.Closed, CaseStatus.Escalated])
    })

    it('signs in with the role and name given', async () => {
      const session = await createFixtureApiClient().login({ role: 'compliance', displayName: 'Eve' })
      expect(session).toEqual({ role: 'compliance', displayName: 'Eve' })
    })
  })

  describe('when the API answers with an error', () => {
    it('throws an ApiError with status and code', async () => {
      const failure = createFixtureApiClient().getCase(missingCaseId)
      await expect(failure).rejects.toMatchObject({ status: 404, code: 'not_found' })
      await expect(failure).rejects.toBeInstanceOf(ApiError)
    })

    it('throws an ApiError with a generic code when the body is not an error body', async () => {
      const client = createApiClient({
        fetch: () => Promise.resolve(new Response('oops', { status: 502 })),
        baseUrl: '',
      })
      await expect(client.getSession()).rejects.toMatchObject({ status: 502, code: 'unknown_error' })
    })
  })

  describe('when the API answers with a body that breaks the contract', () => {
    it('rejects instead of returning unchecked data', async () => {
      const fetchBadSession = (): Promise<Response> =>
        Promise.resolve(Response.json({ role: 'admin', displayName: 'X' }))
      const client = createApiClient({ fetch: fetchBadSession, baseUrl: '' })
      await expect(client.getSession()).rejects.toThrow()
    })
  })

  describe('request building', () => {
    it('forwards the cookie and sends the query string', async () => {
      const seen: { url: string; cookie: string | null }[] = []
      const client = createApiClient({
        baseUrl: 'http://api.test',
        cookie: 'session=abc',
        fetch: (url, init) => {
          seen.push({ url, cookie: new Headers(init.headers).get('cookie') })
          return Promise.resolve(Response.json({ cases: [], hiddenComplianceCount: 0 }))
        },
      })
      await client.listCases({ status: CaseStatus.Closed })
      expect(seen).toEqual([{ url: 'http://api.test/api/cases?status=closed', cookie: 'session=abc' }])
    })
  })
})

describe('createApiClient timeout', () => {
  it('aborts a request that takes too long', async () => {
    const hangs = (_url: string, init: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted', { cause: init.signal?.reason })))
      })
    const client = createApiClient({ fetch: hangs, baseUrl: '', timeoutMs: 20 })
    await expect(client.getSession()).rejects.toMatchObject({ cause: { name: 'TimeoutError' } })
  })
})

describe('describeError', () => {
  it('shows the API message and hides anything else', () => {
    expect(describeError(new ApiError(409, 'conflict', 'Already decided'))).toBe('Already decided')
    expect(describeError(new TypeError('secret detail'))).toBe('The request failed. Please try again.')
  })
})
