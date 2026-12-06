import { describe, expect, it } from 'vitest'

import {
  breakSummary,
  countBreaks,
  countChecks,
  hasOpenSuspense,
  paymentCountText,
  suspenseRow,
} from '../ledger-checks'
import {
  RECONCILIATION_CLEAN,
  RECONCILIATION_WITH_DIFFERENCE,
  SUSPENSE_AGING_EMPTY,
  SUSPENSE_AGING_OPEN,
} from '../ledger-checks-data'
import { SuspenseAgeBucket } from '../../../../../../contract/api/ledger-api.types'
import { Currency } from '../../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../../contract/money/minor-units'
import { RailName } from '../../../../../../contract/rails/rail-types'

describe('suspenseRow', () => {
  it('orders the buckets as the columns, fills missing ones with zero and totals the rail', () => {
    const row = suspenseRow({
      rail: RailName.Sepa,
      currency: Currency.Eur,
      buckets: [
        { bucket: SuspenseAgeBucket.OverSevenDays, count: 1, amount: toMinorUnits(300n) },
        { bucket: SuspenseAgeBucket.UnderOneHour, count: 2, amount: toMinorUnits(50n) },
      ],
    })

    expect(row).toStrictEqual({
      cells: [
        { bucket: SuspenseAgeBucket.UnderOneHour, count: 2, amount: 50n },
        { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 0, amount: 0n },
        { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 0, amount: 0n },
        { bucket: SuspenseAgeBucket.OverSevenDays, count: 1, amount: 300n },
      ],
      total: { count: 3, amount: 350n },
    })
  })
})

describe('hasOpenSuspense', () => {
  it('is true only when some bucket holds a payment', () => {
    expect([hasOpenSuspense(SUSPENSE_AGING_OPEN), hasOpenSuspense(SUSPENSE_AGING_EMPTY)]).toStrictEqual([true, false])
  })
})

describe('countBreaks', () => {
  it('counts the checks with a non-zero difference', () => {
    expect([countBreaks(RECONCILIATION_CLEAN), countBreaks(RECONCILIATION_WITH_DIFFERENCE)]).toStrictEqual([0, 1])
  })
})

describe('breakSummary', () => {
  it('says every check reconciles, or how many show a difference', () => {
    expect([breakSummary(0, 6), breakSummary(1, 6), breakSummary(2, 6)]).toStrictEqual([
      'All 6 checks reconcile',
      '1 check shows a difference',
      '2 checks show a difference',
    ])
    expect(countChecks(RECONCILIATION_CLEAN)).toBeGreaterThan(0)
  })
})

describe('paymentCountText', () => {
  it('says payment or payments', () => {
    expect([paymentCountText(0), paymentCountText(1), paymentCountText(4)]).toStrictEqual([
      '0 payments',
      '1 payment',
      '4 payments',
    ])
  })
})
