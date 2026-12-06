/** Each wait is this many times the one before. */
const BACKOFF_FACTOR = 2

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
 * Waits for an operation, but no longer than `timeoutMs`. The operation itself is not cancelled.
 * @param operation - the pending call
 * @param limit - the timeout in milliseconds and the error to reject with when it runs out
 * @returns what the operation resolves to
 * @throws the error `limit.timeoutError` makes when the time runs out first
 */
export async function withTimeout<T>(
  operation: Promise<T>,
  limit: { readonly timeoutMs: number; readonly timeoutError: () => Error },
): Promise<T> {
  let timer: NodeJS.Timeout | undefined

  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(limit.timeoutError()), limit.timeoutMs)
  })

  try {
    return await Promise.race([operation, expired])
  } finally {
    clearTimeout(timer)
  }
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
 * Works through the items left in `queue`, one at a time. Workers that share one iterator never
 * take the same item, because each `next()` hands out a different one.
 */
async function drain<T>(queue: IterableIterator<T>, work: (item: T) => Promise<void>): Promise<void> {
  for (const item of queue) await work(item)
}

/**
 * Runs `work` on every item, with at most `limit` running at once.
 * @param items - the items to work on
 * @param limit - the maximum number of `work` calls at once
 * @param work - the work for one item. If it throws, the returned promise rejects with the first error, and the
 *   remaining items still run.
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  const queue = items.values()

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => drain(queue, work)))
}
