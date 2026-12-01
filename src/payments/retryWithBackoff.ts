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
