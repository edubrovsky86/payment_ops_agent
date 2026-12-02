/** Source of the current time, injected so tests control it. */
export interface Clock {
  /** Returns the current time. */
  now(): Date
}

/**
 * Creates a clock that reads the system time.
 * @returns a `Clock` backed by `Date`
 */
export function createSystemClock(): Clock {
  return { now: () => new Date() }
}
