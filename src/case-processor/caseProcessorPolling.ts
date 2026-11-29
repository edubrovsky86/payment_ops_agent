/** Fast enough for the demo, light on the database (docs/domain.md). */
export const CASE_POLL_INTERVAL_MS = 2_000

/** Random extra wait so several case processors do not poll in step (docs/domain.md). */
export const CASE_POLL_JITTER_MS = 500

/**
 * The wait before the next poll: the interval plus up to the jitter.
 * @param random - a number in [0, 1), `Math.random` in production
 */
export function nextPollDelayMs(random: number): number {
  return CASE_POLL_INTERVAL_MS + Math.floor(random * CASE_POLL_JITTER_MS)
}
