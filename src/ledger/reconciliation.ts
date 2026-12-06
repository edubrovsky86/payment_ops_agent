import { ReconciliationCheck, SuspenseAgeBucket } from '../../contract/api/ledger-api'
import { UnreachableError } from '../../contract/errors/app.errors'
import { PaymentStatus } from '../../contract/payments/payment'
import { toMinorUnits } from '../../contract/money/minor-units'

import type { ReconciliationLine, SuspenseAgeBucketView } from '../../contract/api/ledger-api'
import type { MinorUnits } from '../../contract/money/minor-units'
import type { LedgerAccount } from './ledger'

/**
 * The money one payment still has in a suspense account, and how long ago it last entered, measured against the
 * `now` the caller passed in (the injected clock), never the database's own time.
 */
export interface SuspenseHolding {
  readonly amount: MinorUnits
  /** Milliseconds from the last entry into suspense to `now`; negative when the entry is later than `now`. */
  readonly ageMs: number
}

/** A rail's system accounts, one per check. All in the rail's currency. */
export type RailAccounts = Readonly<Record<ReconciliationCheck, LedgerAccount>>

/** What one rail's reconciliation reads from one database snapshot. */
export interface RailSnapshot {
  /** Each account's balance, the `SUM` of its entries. */
  readonly balances: Readonly<Record<ReconciliationCheck, MinorUnits>>
  /** The rail's payments, summed per status, in the rail's currency. */
  readonly payments: readonly PaymentTotal[]
}

/** The payments of one status: how many and their summed amount. */
export interface PaymentTotal {
  readonly status: PaymentStatus
  readonly amount: MinorUnits
  readonly count: number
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
 * The payment states whose money each account holds (src/ledger/README.md, Postings). The hold is posted when a payment
 * is created and leaves on release, settlement or failure; settlement stays until a return moves it to suspense;
 * suspense holds a failed or returned payment until a fix resolves it.
 */
export const RECONCILED_STATUSES: Readonly<Record<ReconciliationCheck, readonly PaymentStatus[]>> = {
  [ReconciliationCheck.Holds]: [PaymentStatus.Created, PaymentStatus.Submitted],
  [ReconciliationCheck.RailSettlement]: [PaymentStatus.Settled],
  [ReconciliationCheck.Suspense]: [PaymentStatus.Failed, PaymentStatus.Returned],
}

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

/**
 * Compares each account's balance with the payments whose money it should hold.
 * @param accounts - the rail's accounts, which name the lines
 * @param snapshot - balances and payment totals read together
 * @returns one line per check; a non-zero `difference` (balance minus payments) is a break
 * @throws UnreachableError when the accounts are not all in one currency (the seed gives each rail one)
 */
export function reconcileRail(accounts: RailAccounts, snapshot: RailSnapshot): ReconciliationLine[] {
  const currencies = new Set(Object.values(accounts).map((account) => account.currency))
  if (currencies.size !== 1) throw new UnreachableError('A rail reconciles in one currency, but its accounts differ')

  return Object.values(ReconciliationCheck).map((check) => {
    const statuses: readonly PaymentStatus[] = RECONCILED_STATUSES[check]
    const matching = snapshot.payments.filter((total) => statuses.includes(total.status))
    const paymentTotal = toMinorUnits(matching.reduce((sum, total) => sum + total.amount, 0n))
    const ledgerBalance = snapshot.balances[check]

    return {
      check,
      accountName: accounts[check].name,
      ledgerBalance,
      paymentTotal,
      paymentCount: matching.reduce((sum, total) => sum + total.count, 0),
      difference: toMinorUnits(ledgerBalance - paymentTotal),
    }
  })
}
