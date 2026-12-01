/** A test called a mock method it did not set up. */
export class NotMockedError extends Error {
  constructor(method: string) {
    super(`${method} was called but the test did not set it up`)
    this.name = 'NotMockedError'
  }
}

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
