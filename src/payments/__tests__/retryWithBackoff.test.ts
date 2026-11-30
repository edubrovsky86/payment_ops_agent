import { describe, expect, it } from 'vitest'

import { PaymentTimeoutError } from '../paymentErrors'
import { retryWithBackoff } from '../retryWithBackoff'
import { withTimeout } from '../withTimeout'

describe('retryWithBackoff', () => {
  describe('when the operation succeeds after failures', () => {
    it('waits longer after each failure and returns the result', async () => {
      const delays: number[] = []
      let calls = 0

      const result = await retryWithBackoff(
        () => (++calls < 3 ? Promise.reject(new Error('no')) : Promise.resolve('ok')),
        {
          maxAttempts: 5,
          baseDelayMs: 10,
          delay: (ms) => Promise.resolve(void delays.push(ms)),
          onFailure: () => undefined,
        },
      )

      expect([result, delays]).toStrictEqual(['ok', [10, 20]])
    })
  })

  describe('when every attempt fails', () => {
    it('throws the last error after the attempts', async () => {
      const failures: number[] = []

      await expect(
        retryWithBackoff(() => Promise.reject(new Error('always')), {
          maxAttempts: 3,
          baseDelayMs: 1,
          delay: () => Promise.resolve(),
          onFailure: (_err, attempt) => failures.push(attempt),
        }),
      ).rejects.toThrow('always')

      expect(failures).toStrictEqual([1, 2, 3])
    })
  })
})

describe('withTimeout', () => {
  it('returns what the operation resolves to in time', async () => {
    expect(await withTimeout(Promise.resolve(7), { timeoutMs: 50, name: 'op' })).toBe(7)
  })

  it('throws PaymentTimeoutError when the operation is too slow', async () => {
    await expect(withTimeout(new Promise(() => undefined), { timeoutMs: 5, name: 'op' })).rejects.toThrow(
      PaymentTimeoutError,
    )
  })
})
