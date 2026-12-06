import { SuspenseAgeBucket } from '../../../contract/api/ledger-api.types'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { SuspenseAgeBucketView } from '../../../contract/api/ledger-api.types'
import type { MinorUnits } from '../../../contract/money/minor-units'

/**
 * The money one payment still has in a suspense account, and how long ago it last entered, measured against the
 * `now` the caller passed in (the injected clock), never the database's own time.
 */
export interface SuspenseHolding {
  readonly amount: MinorUnits
  /** Milliseconds from the last entry into suspense to `now`; negative when the entry is later than `now`. */
  readonly ageMs: number
}

const MS_PER_HOUR = 3_600_000

const HOURS_PER_DAY = 24

const DAYS_PER_WEEK = 7

/**
 * The exclusive upper age of each bucket, youngest first; older money falls in `OverSevenDays`. The bounds follow
 * how an exceptions desk triages: within the hour is a case still being worked, within a day is today's queue,
 * within a week needs chasing, and older is an aged item to escalate.
 */
const SUSPENSE_AGE_LIMITS_MS: readonly (readonly [SuspenseAgeBucket, number])[] = [
  [SuspenseAgeBucket.UnderOneHour, MS_PER_HOUR],
  [SuspenseAgeBucket.OneHourToOneDay, MS_PER_HOUR * HOURS_PER_DAY],
  [SuspenseAgeBucket.OneDayToSevenDays, MS_PER_HOUR * HOURS_PER_DAY * DAYS_PER_WEEK],
]

/**
 * The bucket of an age.
 * @param ageMs - how long the money has been in suspense; a negative age counts as youngest
 */
export function suspenseAgeBucket(ageMs: number): SuspenseAgeBucket {
  const match = SUSPENSE_AGE_LIMITS_MS.find(([, limit]) => ageMs < limit)

  return match ? match[0] : SuspenseAgeBucket.OverSevenDays
}

/**
 * Sorts the open suspense of one account into age buckets.
 * @param holdings - the open suspense of one account, so one currency, with ages already measured from one `now`
 * @returns every bucket, youngest first, with its payment count and summed amount (zero when empty)
 */
export function bucketSuspenseByAge(holdings: readonly SuspenseHolding[]): SuspenseAgeBucketView[] {
  const buckets = Object.values(SuspenseAgeBucket).map((bucket) => ({ bucket, count: 0, amount: 0n }))

  for (const holding of holdings) {
    const target = buckets.find((entry) => entry.bucket === suspenseAgeBucket(holding.ageMs))
    if (!target) continue

    target.count += 1
    target.amount += holding.amount
  }

  return buckets.map((entry) => ({ bucket: entry.bucket, count: entry.count, amount: toMinorUnits(entry.amount) }))
}
