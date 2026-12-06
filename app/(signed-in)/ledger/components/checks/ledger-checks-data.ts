import {
  ReconciliationCheck,
  SuspenseAgeBucket,
  type RailReconciliation,
  type ReconciliationResponse,
  type SuspenseAgingResponse,
} from '../../../../../contract/api/ledger-api.types'
import { Currency } from '../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../contract/money/minor-units'
import { RailName } from '../../../../../contract/rails/rail-types'

const AS_OF = '2026-03-10T12:00:00.000Z'

/** A rail whose every check reconciles, with these balances. */
interface ReconciledRailFixture {
  readonly rail: RailName
  readonly currency: Currency
  readonly suffix: string
  readonly amounts: Readonly<Record<ReconciliationCheck, bigint>>
}

function zeroBuckets(): SuspenseAgingResponse['rails'][number]['buckets'] {
  return Object.values(SuspenseAgeBucket).map((bucket) => ({ bucket, count: 0, amount: toMinorUnits(0n) }))
}

/** Story fixture: open suspense on both rails, some of it more than a week old. */
export const SUSPENSE_AGING_OPEN: SuspenseAgingResponse = {
  asOf: AS_OF,
  rails: [
    {
      rail: RailName.Sepa,
      currency: Currency.Eur,
      buckets: [
        { bucket: SuspenseAgeBucket.UnderOneHour, count: 2, amount: toMinorUnits(45_000n) },
        { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 1, amount: toMinorUnits(12_050n) },
        { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 0, amount: toMinorUnits(0n) },
        { bucket: SuspenseAgeBucket.OverSevenDays, count: 1, amount: toMinorUnits(310_000n) },
      ],
    },
    {
      rail: RailName.Stablecoin,
      currency: Currency.Usdc,
      buckets: [
        { bucket: SuspenseAgeBucket.UnderOneHour, count: 0, amount: toMinorUnits(0n) },
        { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 0, amount: toMinorUnits(0n) },
        { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 1, amount: toMinorUnits(2_500_000_001n) },
        { bucket: SuspenseAgeBucket.OverSevenDays, count: 0, amount: toMinorUnits(0n) },
      ],
    },
  ],
}

/** Story fixture: nothing in suspense on either rail. */
export const SUSPENSE_AGING_EMPTY: SuspenseAgingResponse = {
  asOf: AS_OF,
  rails: [
    { rail: RailName.Sepa, currency: Currency.Eur, buckets: zeroBuckets() },
    { rail: RailName.Stablecoin, currency: Currency.Usdc, buckets: zeroBuckets() },
  ],
}

/** Payments behind each non-empty fixture line. */
const PAYMENTS_PER_LINE = 2

function reconciledRail({ rail, currency, suffix, amounts }: ReconciledRailFixture): RailReconciliation {
  return {
    rail,
    currency,
    lines: Object.values(ReconciliationCheck).map((check) => ({
      check,
      accountName: `${check}_${suffix}`,
      ledgerBalance: toMinorUnits(amounts[check]),
      paymentTotal: toMinorUnits(amounts[check]),
      paymentCount: amounts[check] === 0n ? 0 : PAYMENTS_PER_LINE,
      difference: toMinorUnits(0n),
    })),
  }
}

const SEPA_RECONCILED = reconciledRail({
  rail: RailName.Sepa,
  currency: Currency.Eur,
  suffix: 'sepa',
  amounts: {
    [ReconciliationCheck.Holds]: 12_000n,
    [ReconciliationCheck.RailSettlement]: 4_250_000n,
    [ReconciliationCheck.Suspense]: 367_050n,
  },
})

const STABLE_RECONCILED = reconciledRail({
  rail: RailName.Stablecoin,
  currency: Currency.Usdc,
  suffix: 'stable',
  amounts: {
    [ReconciliationCheck.Holds]: 0n,
    [ReconciliationCheck.RailSettlement]: 9_000_000_000n,
    [ReconciliationCheck.Suspense]: 2_500_000_001n,
  },
})

/** Story fixture: every check on both rails reconciles. */
export const RECONCILIATION_CLEAN: ReconciliationResponse = { asOf: AS_OF, rails: [SEPA_RECONCILED, STABLE_RECONCILED] }

/** Story fixture: SEPA holds is 50.00 EUR short of its in-flight payments (a hold that was never posted). */
export const RECONCILIATION_WITH_DIFFERENCE: ReconciliationResponse = {
  asOf: AS_OF,
  rails: [
    {
      ...SEPA_RECONCILED,
      lines: SEPA_RECONCILED.lines.map((line) =>
        line.check === ReconciliationCheck.Holds
          ? {
              ...line,
              paymentTotal: toMinorUnits(17_000n),
              paymentCount: 3,
              difference: toMinorUnits(-5_000n),
            }
          : line,
      ),
    },
    STABLE_RECONCILED,
  ],
}
