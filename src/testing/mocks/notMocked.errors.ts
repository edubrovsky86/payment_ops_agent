/** A test called a mock method it did not set up. */
export class NotMockedError extends Error {
  constructor(method: string) {
    super(`${method} was called but the test did not set it up`)
    this.name = 'NotMockedError'
  }
}
