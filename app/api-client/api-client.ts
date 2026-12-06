import { z } from 'zod'

import {
  accountsResponseSchema,
  reconciliationResponseSchema,
  suspenseAgingResponseSchema,
  transactionsResponseSchema,
  type AccountsResponse,
  type ReconciliationResponse,
  type SuspenseAgingResponse,
  type TransactionsResponse,
} from '../../contract/api/ledger-api'
import { auditResponseSchema, type AuditQuery, type AuditResponse } from '../../contract/api/audit-api'
import { caseDetailSchema, type CaseDetail } from '../../contract/api/case-detail-api'
import { caseListResponseSchema, type CaseListQuery, type CaseListResponse } from '../../contract/api/case-list-api'
import { errorBodySchema } from '../../contract/api/error-body-api'
import {
  evalRunSchema,
  evalsResponseSchema,
  type EvalRun,
  type EvalsResponse,
  type RunEvalsRequest,
} from '../../contract/api/eval-api'
import {
  loadDemoBatchResponseSchema,
  type LoadDemoBatchRequest,
  type LoadDemoBatchResponse,
} from '../../contract/api/demo-api'
import { overviewResponseSchema, type OverviewResponse } from '../../contract/api/overview-api'
import {
  reversalRequestViewSchema,
  reversalRequestsResponseSchema,
  type ApproveReversalRequest,
  type RejectReversalRequest,
  type RequestReversalRequest,
  type ReversalRequestView,
  type ReversalRequestsResponse,
} from '../../contract/api/reversal-api'
import {
  type ApproveRequest,
  type CustomerReplyRequest,
  type RejectRequest,
  type SubmitProposalRequest,
} from '../../contract/api/case-action-api'
import { sessionSchema, type LoginRequest, type Session } from '../../contract/auth/session'
import { type CaseId, type ReversalRequestId } from '../../contract/ids/entity-ids'
import { ApiError } from './api.errors'

/** Code used when the response is not a well-formed error body. */
const UNKNOWN_ERROR_CODE = 'unknown_error'

/** The `fetch` the client calls. Injected so tests can replace it. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/** Everything the UI reads or writes through `/api`. Responses are parsed with the shared Zod schemas. */
export interface ApiClient {
  getSession(): Promise<Session>
  login(request: LoginRequest): Promise<Session>
  listCases(query: CaseListQuery): Promise<CaseListResponse>
  getCase(id: CaseId): Promise<CaseDetail>
  approveCase(id: CaseId, request: ApproveRequest): Promise<CaseDetail>
  rejectCase(id: CaseId, request: RejectRequest): Promise<CaseDetail>
  /** A human edit of the proposal, or the fix for an escalated case. */
  submitProposal(id: CaseId, request: SubmitProposalRequest): Promise<CaseDetail>
  /** The customer's answer to a request for information. */
  replyToCase(id: CaseId, request: CustomerReplyRequest): Promise<CaseDetail>
  getOverview(): Promise<OverviewResponse>
  getAccounts(): Promise<AccountsResponse>
  /** The newest ledger transactions, or only those a case posted. */
  getTransactions(query: { readonly caseId?: CaseId; readonly page?: number }): Promise<TransactionsResponse>
  /** Each rail's open suspense by age. */
  getSuspenseAging(): Promise<SuspenseAgingResponse>
  /** Each rail's system account balances against its payments. */
  getReconciliation(): Promise<ReconciliationResponse>
  /** The open requests to reverse a posted transaction. */
  getReversalRequests(): Promise<ReversalRequestsResponse>
  /** Asks for a posted transaction to be reversed; two other reviewers approve it. */
  requestReversal(request: RequestReversalRequest): Promise<ReversalRequestView>
  approveReversal(id: ReversalRequestId, request: ApproveReversalRequest): Promise<ReversalRequestView>
  rejectReversal(id: ReversalRequestId, request: RejectReversalRequest): Promise<ReversalRequestView>
  getAudit(query: AuditQuery): Promise<AuditResponse>
  loadDemoBatch(request: LoadDemoBatchRequest): Promise<LoadDemoBatchResponse>
  /** The latest stored eval runs. */
  getEvals(): Promise<EvalsResponse>
  /** Starts a scripted eval run. The real model cannot be started through the API. */
  runEvals(request: RunEvalsRequest): Promise<EvalRun>
  /** Ends the session. */
  logout(): Promise<void>
}

/** Options of `createApiClient`. `cookie` is the incoming `cookie` header, forwarded when rendering on the server. */
export interface ApiClientOptions {
  readonly fetch: FetchLike
  readonly baseUrl: string
  readonly cookie?: string
  /** Per-request timeout. Defaults to `REQUEST_TIMEOUT_MS`. */
  readonly timeoutMs?: number
}

const HttpMethod = { Get: 'GET', Post: 'POST', Delete: 'DELETE' } as const
type HttpMethod = (typeof HttpMethod)[keyof typeof HttpMethod]

/** No call may wait forever. */
const REQUEST_TIMEOUT_MS = 10_000

interface RequestSpec<T> {
  readonly method: HttpMethod
  readonly path: string
  readonly schema: z.ZodType<T>
  readonly body?: unknown
}

function casePath(id: CaseId): string {
  return `/api/cases/${encodeURIComponent(id)}`
}

function reversalPath(id: ReversalRequestId): string {
  return `/api/ledger/reversals/${encodeURIComponent(id)}`
}

function toApiError(status: number, payload: unknown): ApiError {
  const body = errorBodySchema.safeParse(payload)

  if (body.success) return new ApiError(status, body.data.error.code, body.data.error.message)

  return new ApiError(status, UNKNOWN_ERROR_CODE, `Request failed with status ${status}`)
}

async function send<T>(options: ApiClientOptions, spec: RequestSpec<T>): Promise<T> {
  const headers = new Headers({ accept: 'application/json' })

  if (spec.body !== undefined) headers.set('content-type', 'application/json')
  if (options.cookie) headers.set('cookie', options.cookie)

  const response = await options.fetch(`${options.baseUrl}${spec.path}`, {
    method: spec.method,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
    ...(spec.body === undefined ? {} : { body: JSON.stringify(spec.body) }),
  })

  const payload: unknown = await response.json().catch(() => null)

  if (!response.ok) throw toApiError(response.status, payload)

  return spec.schema.parse(payload)
}

function toQueryString(query: Readonly<Record<string, string | number | undefined>>): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }

  const text = params.toString()

  return text ? `?${text}` : ''
}

/**
 * Builds the typed client for `/api`.
 * @param options - fetch implementation, base URL and optional cookie to forward
 * @returns the client
 */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const request = <T>(spec: RequestSpec<T>): Promise<T> => send(options, spec)

  return {
    getSession: () => request({ method: HttpMethod.Get, path: '/api/session', schema: sessionSchema }),
    login: (body) => request({ method: HttpMethod.Post, path: '/api/session', schema: sessionSchema, body }),
    listCases: (query) =>
      request({ method: HttpMethod.Get, path: `/api/cases${toQueryString(query)}`, schema: caseListResponseSchema }),
    getCase: (id) => request({ method: HttpMethod.Get, path: casePath(id), schema: caseDetailSchema }),
    approveCase: (id, body) =>
      request({ method: HttpMethod.Post, path: `${casePath(id)}/approve`, schema: caseDetailSchema, body }),
    rejectCase: (id, body) =>
      request({ method: HttpMethod.Post, path: `${casePath(id)}/reject`, schema: caseDetailSchema, body }),
    submitProposal: (id, body) =>
      request({ method: HttpMethod.Post, path: `${casePath(id)}/proposals`, schema: caseDetailSchema, body }),
    replyToCase: (id, body) =>
      request({ method: HttpMethod.Post, path: `${casePath(id)}/reply`, schema: caseDetailSchema, body }),
    getOverview: () => request({ method: HttpMethod.Get, path: '/api/overview', schema: overviewResponseSchema }),
    getAccounts: () =>
      request({ method: HttpMethod.Get, path: '/api/ledger/accounts', schema: accountsResponseSchema }),
    getTransactions: (query) =>
      request({
        method: HttpMethod.Get,
        path: `/api/ledger/transactions${toQueryString(query)}`,
        schema: transactionsResponseSchema,
      }),
    getSuspenseAging: () =>
      request({ method: HttpMethod.Get, path: '/api/ledger/suspense-aging', schema: suspenseAgingResponseSchema }),
    getReconciliation: () =>
      request({ method: HttpMethod.Get, path: '/api/ledger/reconciliation', schema: reconciliationResponseSchema }),
    getReversalRequests: () =>
      request({ method: HttpMethod.Get, path: '/api/ledger/reversals', schema: reversalRequestsResponseSchema }),
    requestReversal: (body) =>
      request({ method: HttpMethod.Post, path: '/api/ledger/reversals', schema: reversalRequestViewSchema, body }),
    approveReversal: (id, body) =>
      request({
        method: HttpMethod.Post,
        path: `${reversalPath(id)}/approve`,
        schema: reversalRequestViewSchema,
        body,
      }),
    rejectReversal: (id, body) =>
      request({ method: HttpMethod.Post, path: `${reversalPath(id)}/reject`, schema: reversalRequestViewSchema, body }),
    getAudit: (query) =>
      request({ method: HttpMethod.Get, path: `/api/audit${toQueryString(query)}`, schema: auditResponseSchema }),
    loadDemoBatch: (body) =>
      request({ method: HttpMethod.Post, path: '/api/demo/batch', schema: loadDemoBatchResponseSchema, body }),
    getEvals: () => request({ method: HttpMethod.Get, path: '/api/evals', schema: evalsResponseSchema }),
    runEvals: (body) => request({ method: HttpMethod.Post, path: '/api/evals/run', schema: evalRunSchema, body }),
    logout: async () => {
      await request({ method: HttpMethod.Delete, path: '/api/session', schema: z.null() })
    },
  }
}
