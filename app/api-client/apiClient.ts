import type { z } from 'zod'

import {
  caseDetailSchema,
  caseListResponseSchema,
  errorBodySchema,
  sessionSchema,
  type ApproveRequest,
  type CaseDetail,
  type CaseId,
  type CaseListQuery,
  type CaseListResponse,
  type LoginRequest,
  type RejectRequest,
  type Session,
} from '../../src/types'
import { ApiError, UNKNOWN_ERROR_CODE } from './ApiError'

/** The `fetch` the client calls. Injected so tests and fixture mode can replace it. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/** Everything the UI reads or writes through `/api`. Responses are parsed with the shared Zod schemas. */
export interface ApiClient {
  getSession(): Promise<Session>
  login(request: LoginRequest): Promise<Session>
  listCases(query: CaseListQuery): Promise<CaseListResponse>
  getCase(id: CaseId): Promise<CaseDetail>
  approveCase(id: CaseId, request: ApproveRequest): Promise<CaseDetail>
  rejectCase(id: CaseId, request: RejectRequest): Promise<CaseDetail>
}

/** Options of `createApiClient`. `cookie` is the incoming `cookie` header, forwarded when rendering on the server. */
export interface ApiClientOptions {
  readonly fetch: FetchLike
  readonly baseUrl: string
  readonly cookie?: string
  /** Per-request timeout. Defaults to `REQUEST_TIMEOUT_MS`. */
  readonly timeoutMs?: number
}

const HttpMethod = { Get: 'GET', Post: 'POST' } as const
type HttpMethod = (typeof HttpMethod)[keyof typeof HttpMethod]

/** No call may wait forever. */
const REQUEST_TIMEOUT_MS = 10_000

interface RequestSpec<T> {
  readonly method: HttpMethod
  readonly path: string
  readonly schema: z.ZodType<T>
  readonly body?: unknown
}

/**
 * Builds the typed client for `/api`.
 * @param options - fetch implementation, base URL and optional cookie to forward
 * @returns the client
 */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const request = <T>(spec: RequestSpec<T>): Promise<T> => send(options, spec)
  const casePath = (id: CaseId): string => `/api/cases/${encodeURIComponent(id)}`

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
  }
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

function toApiError(status: number, payload: unknown): ApiError {
  const body = errorBodySchema.safeParse(payload)
  if (body.success) return new ApiError(status, body.data.error.code, body.data.error.message)
  return new ApiError(status, UNKNOWN_ERROR_CODE, `Request failed with status ${status}`)
}

function toQueryString(query: CaseListQuery): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value)
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}
