import { describeError } from './failed-call'

/** Tags of `SectionResult`. */
export const SectionResultType = {
  Loaded: 'loaded',
  Failed: 'failed',
} as const

/** What a section shows after its call: the data, or a message for the error state. */
export type SectionResult<T> =
  | { readonly type: typeof SectionResultType.Loaded; readonly value: T }
  | { readonly type: typeof SectionResultType.Failed; readonly message: string }

/**
 * Runs one call of a page section so a failure becomes the section's error state instead of failing the page.
 * @param call - the API call
 * @returns the data, or the message to show
 */
export async function settleCall<T>(call: () => Promise<T>): Promise<SectionResult<T>> {
  try {
    return { type: SectionResultType.Loaded, value: await call() }
  } catch (error) {
    return { type: SectionResultType.Failed, message: describeError(error) }
  }
}
