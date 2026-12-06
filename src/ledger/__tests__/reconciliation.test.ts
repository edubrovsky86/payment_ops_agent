import { describe, expect, it } from 'vitest'

import { bucketSuspenseByAge, suspenseAgeBucket } from '../reconciliation/bucket-suspense-by-age'
import { reconcileRail } from '../reconciliation/reconcile-rail'
import { UnreachableError } from '../../../contract/errors/app.errors'
import { ReconciliationCheck, SuspenseAgeBucket } from '../../../contract/api/ledger-api.types'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { AccountKind } from '../../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { PaymentStatus } from '../../../contract/payments/payment.types'

import type { RailAccounts, RailSnapshot } from '../reconciliation/reconcile-rail'
import type { LedgerAccount } from '../ledger.types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function account(name: string, currency: Currency = Currency.Eur): LedgerAccount {
  return { id: accountIdSchema.parse(name), name, kind: AccountKind.System, currency }
}

const SEPA_ACCOUNTS: RailAccounts = {
  [ReconciliationCheck.Holds]: account('holds_sepa'),
  [ReconciliationCheck.RailSettlement]: account('rail_settlement_sepa'),
  [ReconciliationCheck.Suspense]: account('suspense_sepa'),
}

describe('suspenseAgeBucket', () => {
  it.each([
    [-MINUTE, SuspenseAgeBucket.UnderOneHour],
    [0, SuspenseAgeBucket.UnderOneHour],
    [HOUR - 1, SuspenseAgeBucket.UnderOneHour],
    [HOUR, SuspenseAgeBucket.OneHourToOneDay],
    [DAY - 1, SuspenseAgeBucket.OneHourToOneDay],
    [DAY, SuspenseAgeBucket.OneDayToSevenDays],
    [7 * DAY - 1, SuspenseAgeBucket.OneDayToSevenDays],
    [7 * DAY, SuspenseAgeBucket.OverSevenDays],
    [90 * DAY, SuspenseAgeBucket.OverSevenDays],
  ])('puts an age of %i ms in %s', (age, bucket) => {
    expect(suspenseAgeBucket(age)).toBe(bucket)
  })
})

describe('bucketSuspenseByAge', () => {
  it('counts and sums each bucket and keeps empty buckets at zero', () => {
    const buckets = bucketSuspenseByAge([
      { amount: toMinorUnits(1_000n), ageMs: 5 * MINUTE },
      { amount: toMinorUnits(2_500n), ageMs: -MINUTE },
      { amount: toMinorUnits(9_999_999_999_999n), ageMs: 10 * DAY },
    ])

    expect(buckets).toStrictEqual([
      { bucket: SuspenseAgeBucket.UnderOneHour, count: 2, amount: 3_500n },
      { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 0, amount: 0n },
      { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 0, amount: 0n },
      { bucket: SuspenseAgeBucket.OverSevenDays, count: 1, amount: 9_999_999_999_999n },
    ])
  })

  it('returns every bucket at zero when nothing is in suspense', () => {
    expect(bucketSuspenseByAge([]).map((entry) => [entry.count, entry.amount])).toStrictEqual([
      [0, 0n],
      [0, 0n],
      [0, 0n],
      [0, 0n],
    ])
  })
})

describe('reconcileRail', () => {
  const snapshot: RailSnapshot = {
    balances: {
      [ReconciliationCheck.Holds]: toMinorUnits(700n),
      [ReconciliationCheck.RailSettlement]: toMinorUnits(5_000n),
      [ReconciliationCheck.Suspense]: toMinorUnits(1_200n),
    },
    payments: [
      { status: PaymentStatus.Created, amount: toMinorUnits(200n), count: 1 },
      { status: PaymentStatus.Submitted, amount: toMinorUnits(500n), count: 2 },
      { status: PaymentStatus.Settled, amount: toMinorUnits(5_000n), count: 4 },
      { status: PaymentStatus.Failed, amount: toMinorUnits(1_000n), count: 1 },
      { status: PaymentStatus.Returned, amount: toMinorUnits(300n), count: 1 },
      { status: PaymentStatus.Rejected, amount: toMinorUnits(40n), count: 1 },
      { status: PaymentStatus.Resolved, amount: toMinorUnits(800n), count: 3 },
    ],
  }

  it('compares each account with the payments in its states and reports the difference', () => {
    expect(reconcileRail(SEPA_ACCOUNTS, snapshot)).toStrictEqual([
      {
        check: ReconciliationCheck.Holds,
        accountName: 'holds_sepa',
        ledgerBalance: 700n,
        paymentTotal: 700n,
        paymentCount: 3,
        difference: 0n,
      },
      {
        check: ReconciliationCheck.RailSettlement,
        accountName: 'rail_settlement_sepa',
        ledgerBalance: 5_000n,
        paymentTotal: 5_000n,
        paymentCount: 4,
        difference: 0n,
      },
      {
        check: ReconciliationCheck.Suspense,
        accountName: 'suspense_sepa',
        ledgerBalance: 1_200n,
        paymentTotal: 1_300n,
        paymentCount: 2,
        difference: -100n,
      },
    ])
  })

  it('reconciles an empty rail at zero', () => {
    const empty: RailSnapshot = {
      balances: {
        [ReconciliationCheck.Holds]: toMinorUnits(0n),
        [ReconciliationCheck.RailSettlement]: toMinorUnits(0n),
        [ReconciliationCheck.Suspense]: toMinorUnits(0n),
      },
      payments: [],
    }

    expect(reconcileRail(SEPA_ACCOUNTS, empty).map((line) => line.difference)).toStrictEqual([0n, 0n, 0n])
  })

  it('throws when the accounts mix currencies', () => {
    const mixed: RailAccounts = {
      ...SEPA_ACCOUNTS,
      [ReconciliationCheck.Suspense]: account('suspense_stable', Currency.Usdc),
    }

    expect(() => reconcileRail(mixed, snapshot)).toThrow(UnreachableError)
  })
})
