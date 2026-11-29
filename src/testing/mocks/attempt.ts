/**
 * Runs a synchronous function and returns its result as a promise, so a throw becomes a rejection like in an
 * `async` method.
 * @param run - the function to run
 * @returns a promise of the result
 */
export function attempt<T>(run: () => T): Promise<T> {
  return new Promise<T>((resolve) => {
    resolve(run())
  })
}
