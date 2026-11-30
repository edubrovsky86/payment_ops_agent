const MS_PER_MINUTE = 60_000
const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = 1_440
const TIMESTAMP_LENGTH = 16

/**
 * Formats the time elapsed since a moment as a short age.
 * @param createdAt - ISO 8601 timestamp
 * @param now - the current time, passed in so the function stays pure
 * @returns for example `4m`, `3h` or `2d`
 */
export function formatAge(createdAt: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / MS_PER_MINUTE))

  if (minutes < MINUTES_PER_HOUR) return `${minutes}m`
  if (minutes < MINUTES_PER_DAY) return `${Math.floor(minutes / MINUTES_PER_HOUR)}h`

  return `${Math.floor(minutes / MINUTES_PER_DAY)}d`
}

/**
 * Formats an ISO timestamp the same way on the server and in the browser.
 * @param iso - ISO 8601 timestamp
 * @returns for example `2026-03-02 10:15 UTC`
 */
export function formatTimestamp(iso: string): string {
  return `${iso.slice(0, TIMESTAMP_LENGTH).replace('T', ' ')} UTC`
}
