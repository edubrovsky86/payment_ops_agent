import { describe, expect, it } from 'vitest'

import { ApiError } from '../../api-client/ApiError'
import { afterFailure, nextAttempt, type DecisionAttempt } from '../idempotencyKeys'

let counter = 0
const newKey = (): string => `key-${++counter}`
const first: DecisionAttempt = { key: 'k0', fingerprint: 'note a', retryable: false }

describe('nextAttempt', () => {
  it('makes a key for the first attempt', () => {
    expect(nextAttempt(null, 'note a', () => 'fresh')).toEqual({
      key: 'fresh',
      fingerprint: 'note a',
      retryable: false,
    })
  })

  it('reuses the key for an identical retry after a network failure', () => {
    const failed = afterFailure(first, new TypeError('network'))
    expect(nextAttempt(failed, 'note a', newKey)).toBe(failed)
  })

  it('reuses the key after a timeout, a 5xx and a 429', () => {
    for (const error of [
      new DOMException('t', 'TimeoutError'),
      new ApiError(503, 'x', 'x'),
      new ApiError(429, 'x', 'x'),
    ]) {
      expect(nextAttempt(afterFailure(first, error), 'note a', newKey).key).toBe('k0')
    }
  })

  it('makes a new key when the request content changed', () => {
    const failed = afterFailure(first, new TypeError('network'))
    expect(nextAttempt(failed, 'note b', () => 'fresh')).toEqual({
      key: 'fresh',
      fingerprint: 'note b',
      retryable: false,
    })
  })

  it('makes a new key after a definitive 4xx answer', () => {
    const refused = afterFailure(first, new ApiError(409, 'conflict', 'x'))
    expect(nextAttempt(refused, 'note a', () => 'fresh').key).toBe('fresh')
  })

  it('makes a new key for an approve that is attempted again with the same fingerprint', () => {
    const refused = afterFailure({ key: 'k0', fingerprint: '', retryable: false }, new ApiError(400, 'x', 'x'))
    expect(nextAttempt(refused, '', () => 'fresh').key).toBe('fresh')
  })
})
