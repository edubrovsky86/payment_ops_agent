import type { z } from 'zod'
import { errorBodySchema } from '../../../contract/api/error-body-api.types'
import { ApiError } from '../api.errors'
import type { ApiClientOptions } from './api-client'

/** Code used when the response is not a well-formed error body. */
const UNKNOWN_ERROR_CODE = 'unknown_error'

export const HttpMethod = { Get: 'GET', Post: 'POST', Delete: 'DELETE' } as const

export type HttpMethod = (typeof HttpMethod)[keyof typeof HttpMethod]

/** No call may wait forever. */
export const REQUEST_TIMEOUT_MS = 10_000

export interface RequestSpec<T> {
  readonly method: HttpMethod
  readonly path: string
  readonly schema: z.ZodType<T>
  readonly body?: unknown
}

function toApiError(status: number, payload: unknown): ApiError {
  const body = errorBodySchema.safeParse(payload)

  if (body.success) return new ApiError(status, body.data.error.code, body.data.error.message)

  return new ApiError(status, UNKNOWN_ERROR_CODE, `Request failed with status ${status}`)
}

export async function send<T>(options: ApiClientOptions, spec: RequestSpec<T>): Promise<T> {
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
