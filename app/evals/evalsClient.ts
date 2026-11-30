import type { z } from 'zod'

import {
  errorBodySchema,
  evalRunSchema,
  evalsResponseSchema,
  type EvalRun,
  type EvalsResponse,
  type RunEvalsRequest,
} from '../../src/types'
import { ApiError, UNKNOWN_ERROR_CODE } from '../api-client/ApiError'

/** The `fetch` the client calls. Injected so tests can replace it. */
export type EvalsFetch = (url: string, init: RequestInit) => Promise<Response>

/** What the evals page reads and writes through `/api/evals`. */
export interface EvalsClient {
  getEvals(): Promise<EvalsResponse>
  /** Starts a scripted run. The real model cannot be started from the browser. */
  runEvals(request: RunEvalsRequest): Promise<EvalRun>
}

/** Options of `createEvalsClient`. `cookie` is the incoming `cookie` header, forwarded when rendering on the server. */
export interface EvalsClientOptions {
  readonly fetch: EvalsFetch
  readonly baseUrl: string
  readonly cookie?: string
}

/** No call may wait forever. */
const REQUEST_TIMEOUT_MS = 10_000

/**
 * Builds the typed client for `/api/evals`. Responses are parsed with the shared Zod schemas.
 * @param options - fetch implementation, base URL and optional cookie to forward
 * @returns the client
 */
export function createEvalsClient(options: EvalsClientOptions): EvalsClient {
  return {
    getEvals: () => send(options, { method: 'GET', path: '/api/evals', schema: evalsResponseSchema }),
    runEvals: (body) => send(options, { method: 'POST', path: '/api/evals/run', schema: evalRunSchema, body }),
  }
}

interface EvalsRequest<T> {
  readonly method: 'GET' | 'POST'
  readonly path: string
  readonly schema: z.ZodType<T>
  readonly body?: unknown
}

async function send<T>(options: EvalsClientOptions, spec: EvalsRequest<T>): Promise<T> {
  const headers = new Headers({ accept: 'application/json' })
  if (spec.body !== undefined) headers.set('content-type', 'application/json')
  if (options.cookie) headers.set('cookie', options.cookie)
  const response = await options.fetch(`${options.baseUrl}${spec.path}`, {
    method: spec.method,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
