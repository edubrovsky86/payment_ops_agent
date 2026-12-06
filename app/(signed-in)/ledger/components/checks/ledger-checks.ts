import {
  ReconciliationCheck,
  SuspenseAgeBucket,
  type RailSuspenseAging,
  type ReconciliationLine,
  type ReconciliationResponse,
  type SuspenseAgeBucketView,
  type SuspenseAgingResponse,
} from '../../../../../contract/api/ledger-api.types'
import { toMinorUnits } from '../../../../../contract/money/minor-units'

/** Column headers of the suspense ageing table. */
export const SUSPENSE_AGE_BUCKET_LABEL: Record<SuspenseAgeBucket, string> = {
  [SuspenseAgeBucket.UnderOneHour]: 'Under 1 hour',
  [SuspenseAgeBucket.OneHourToOneDay]: '1 to 24 hours',
  [SuspenseAgeBucket.OneDayToSevenDays]: '1 to 7 days',
  [SuspenseAgeBucket.OverSevenDays]: 'Over 7 days',
}

/** What each reconciliation line compares. */
export const RECONCILIATION_CHECK_LABEL: Record<ReconciliationCheck, string> = {
  [ReconciliationCheck.Holds]: 'Holds vs in-flight payments',
  [ReconciliationCheck.RailSettlement]: 'Settlement vs settled payments',
  [ReconciliationCheck.Suspense]: 'Suspense vs failed and returned payments',
}

/** One rail's row of the ageing table: every bucket in column order, and the rail's total. */
export interface SuspenseRow {
  readonly cells: readonly SuspenseAgeBucketView[]
  readonly total: Omit<SuspenseAgeBucketView, 'bucket'>
}

/**
 * Lays out a rail's ageing in the table's column order. A bucket the API left out shows as zero.
 * @param rail - one rail's buckets, all in its currency
 */
export function suspenseRow(rail: RailSuspenseAging): SuspenseRow {
  const cells = Object.values(SuspenseAgeBucket).map(
    (bucket) => rail.buckets.find((entry) => entry.bucket === bucket) ?? { bucket, count: 0, amount: toMinorUnits(0n) },
  )

  return {
    cells,
    total: {
      count: cells.reduce((sum, cell) => sum + cell.count, 0),
      amount: toMinorUnits(cells.reduce((sum, cell) => sum + cell.amount, 0n)),
    },
  }
}

/** Whether any rail has money in suspense. */
export function hasOpenSuspense(response: SuspenseAgingResponse): boolean {
  return response.rails.some((rail) => rail.buckets.some((bucket) => bucket.count > 0))
}

/** Whether a check's ledger balance matches its payments. */
export function isReconciled(line: ReconciliationLine): boolean {
  return line.difference === 0n
}

/** How many checks there are, over every rail. */
export function countChecks(response: ReconciliationResponse): number {
  return response.rails.reduce((sum, rail) => sum + rail.lines.length, 0)
}

/** How many checks, over every rail, show a difference. */
export function countBreaks(response: ReconciliationResponse): number {
  return response.rails.reduce((sum, rail) => sum + rail.lines.filter((line) => !isReconciled(line)).length, 0)
}

/** `1 payment` or `3 payments`. */
export function paymentCountText(count: number): string {
  return count === 1 ? '1 payment' : `${count} payments`
}

/** `All 6 checks reconcile`, `1 check shows a difference` or `3 checks show a difference`. */
export function breakSummary(breaks: number, checks: number): string {
  if (breaks === 0) return `All ${checks} checks reconcile`

  return breaks === 1 ? '1 check shows a difference' : `${breaks} checks show a difference`
}
