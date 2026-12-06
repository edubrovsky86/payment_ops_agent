import { ApiError } from './api.errors'
import { HttpStatus } from '../../contract/api/http-status.consts'

/** One attempt at a decision: its idempotency key, the request it belongs to and whether a retry may reuse it. */
export interface DecisionAttempt {
  readonly key: string
  readonly fingerprint: string
  readonly retryable: boolean
}

const STATUS_CLIENT_ERROR_MIN = HttpStatus.BadRequest
const STATUS_CLIENT_ERROR_MAX = 499
/** 4xx answers that say "try again", not "this request is wrong". */
const RETRYABLE_CLIENT_STATUSES: readonly number[] = [HttpStatus.RequestTimeout, HttpStatus.TooManyRequests]

/**
 * Picks the key for the next attempt. The previous key is reused only for an identical request after a
 * failure that may not have reached the server (network, timeout, 5xx). Anything else gets a fresh key.
 * @param previous - the last attempt of this decision, or `null`
 * @param fingerprint - identifies the request content (for a rejection, the note)
 * @param newKey - makes a fresh key
 * @returns the attempt to send
 */
export function nextAttempt(
  previous: DecisionAttempt | null,
  fingerprint: string,
  newKey: () => string,
): DecisionAttempt {
  if (previous?.retryable && previous.fingerprint === fingerprint) return previous
  return { key: newKey(), fingerprint, retryable: false }
}

function isDefinitiveRefusal(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  const clientError = error.status >= STATUS_CLIENT_ERROR_MIN && error.status <= STATUS_CLIENT_ERROR_MAX

  return clientError && !RETRYABLE_CLIENT_STATUSES.includes(error.status)
}

/**
 * Records how an attempt failed.
 * @param attempt - the attempt that failed
 * @param error - what the client threw
 * @returns the attempt, marked retryable unless the server definitively refused it
 */
export function afterFailure(attempt: DecisionAttempt, error: unknown): DecisionAttempt {
  return { ...attempt, retryable: !isDefinitiveRefusal(error) }
}
