import { describe, expect, it } from 'vitest'

import { PaymentTimeoutError } from '../../payments/payment.errors'
import { retryWithBackoff, runWithConcurrency, withTimeout } from '../bounded-async'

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
    expect(
      await withTimeout(Promise.resolve(7), { timeoutMs: 50, timeoutError: () => new PaymentTimeoutError('op', 50) }),
    ).toBe(7)
  })

  it('throws PaymentTimeoutError when the operation is too slow', async () => {
    await expect(
      withTimeout(new Promise(() => undefined), { timeoutMs: 5, timeoutError: () => new PaymentTimeoutError('op', 5) }),
    ).rejects.toThrow(PaymentTimeoutError)
  })
})

describe('runWithConcurrency', () => {
  it('never runs more than the limit at once and works on every item', async () => {
    let running = 0
    let peak = 0
    const done: number[] = []

    await runWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((resolve) => setImmediate(resolve))
      running -= 1
      done.push(item)
    })

    expect([peak, done.sort()]).toStrictEqual([3, [1, 2, 3, 4, 5, 6, 7]])
  })

  it('works on undefined items too', async () => {
    const done: (number | undefined)[] = []

    await runWithConcurrency([undefined, 1, undefined], 2, (item) => {
      done.push(item)

      return Promise.resolve()
    })

    expect(done).toStrictEqual([undefined, 1, undefined])
  })
})
