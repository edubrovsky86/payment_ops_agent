import { NotMockedError } from './not-mocked.errors'

/**
 * The default body of a mock method: fails the test when called, so a test sets up only the methods it expects.
 * @param method - the method name, for the error message
 * @returns a function that always throws `NotMockedError`
 */
export function notMocked(method: string): () => never {
  return () => {
    throw new NotMockedError(method)
  }
}
