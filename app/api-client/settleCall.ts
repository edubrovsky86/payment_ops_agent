import { describeError } from './ApiError'

/** What a section shows after its call: the data, or a message for the error state. */
export type SectionResult<T> =
  { readonly type: 'loaded'; readonly value: T } | { readonly type: 'failed'; readonly message: string }

/**
 * Runs one call of a page section so a failure becomes the section's error state instead of failing the page.
 * @param call - the API call
 * @returns the data, or the message to show
 */
export async function settleCall<T>(call: () => Promise<T>): Promise<SectionResult<T>> {
  try {
    return { type: 'loaded', value: await call() }
  } catch (error) {
    return { type: 'failed', message: describeError(error) }
  }
}
