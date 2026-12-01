import { PaymentTimeoutError } from './paymentErrors'

/** Each wait is this many times the one before. */
const BACKOFF_FACTOR = 2

/**
 * Waits for an operation, but no longer than `timeoutMs`. The operation itself is not cancelled.
 * @param operation - the pending call
 * @param limit - the timeout in milliseconds and a name for the error message
 * @returns what the operation resolves to
 * @throws PaymentTimeoutError when the time runs out first
 */
export async function withTimeout<T>(
  operation: Promise<T>,
  limit: { readonly timeoutMs: number; readonly name: string },
): Promise<T> {
  let timer: NodeJS.Timeout | undefined

  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new PaymentTimeoutError(limit.name, limit.timeoutMs)), limit.timeoutMs)
  })

  try {
    return await Promise.race([operation, expired])
  } finally {
    clearTimeout(timer)
  }
}

/** How often and how slowly `retryWithBackoff` tries again. */
export interface RetryOptions {
  readonly maxAttempts: number
  /** The wait before the second attempt. It doubles after each failure. */
  readonly baseDelayMs: number
  /** Waits the given time. Injected so tests do not sleep. */
  readonly delay: (milliseconds: number) => Promise<void>
  /** Called with every failure, including the last. */
  readonly onFailure: (err: unknown, attempt: number) => void
}

/**
 * Runs an operation until it succeeds or the attempts run out, waiting longer after each failure.
 * @param operation - the work to try, safe to run more than once
 * @param options - attempts, delays and failure logging
 * @returns what the operation returns
 * @throws the last error when every attempt failed
 */
export async function retryWithBackoff<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation()
    } catch (err) {
      options.onFailure(err, attempt)

      if (attempt >= options.maxAttempts) throw err

      await options.delay(options.baseDelayMs * BACKOFF_FACTOR ** (attempt - 1))
    }
  }
}

/**
 * Runs `work` on every item, with at most `limit` running at once.
 * @param items - the items to work on
 * @param limit - the maximum number of `work` calls at once
 * @param work - the work for one item; it must handle its own errors
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0

  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next]

      next += 1

      if (item !== undefined) await work(item)
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}
