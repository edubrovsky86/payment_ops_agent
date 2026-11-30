import { PaymentTimeoutError } from './paymentErrors'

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
