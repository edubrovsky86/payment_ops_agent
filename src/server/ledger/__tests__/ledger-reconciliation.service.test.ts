import { describe, expect, it, vi } from 'vitest'

import { LedgerReconciliationService } from '../ledger-reconciliation.service'
import { mockService } from '../../__tests__/mock-app-services'
import { MockClock } from '../../../testing/mocks/mock-clock'
import { MockLedgerReader } from '../../../testing/mocks/mock-ledger-reader'
import { ReconciliationCheck, SuspenseAgeBucket } from '../../../../contract/api/ledger-api.types'
import { accountIdSchema } from '../../../../contract/ids/entity-ids.types'
import { AccountKind } from '../../../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { PaymentStatus } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/rail-types'

import type { LedgerAccount } from '../../../ledger/ledger.types'
import type { ReconciliationRepository } from '../../../ledger/reconciliation.repository'

const NOW = new Date('2026-03-10T12:00:00.000Z')
const TWO_HOURS_MS = 7_200_000
const EIGHT_DAYS_MS = 691_200_000

function systemAccount(name: string): LedgerAccount {
  return {
    id: accountIdSchema.parse(name),
    name,
    kind: AccountKind.System,
    currency: name.endsWith('_sepa') ? Currency.Eur : Currency.Usdc,
  }
}

function setup(reads: Partial<ReconciliationRepository>, clock = new MockClock(NOW)): LedgerReconciliationService {
  const accounts = new MockLedgerReader()

  accounts.getAccountByName.mockImplementation((name) => Promise.resolve(systemAccount(name)))

  return new LedgerReconciliationService({
    accounts,
    reads: mockService<ReconciliationRepository>(reads),
    clock,
  })
}

describe('LedgerReconciliationService', () => {
  describe('suspenseAging', () => {
    it('buckets each rail suspense account by age from the clock', async () => {
      const openSuspense = vi.fn<ReconciliationRepository['openSuspense']>((account) =>
        Promise.resolve(account === 'suspense_sepa' ? [{ amount: toMinorUnits(1_000n), ageMs: TWO_HOURS_MS }] : []),
      )

      const response = await setup({ openSuspense }).suspenseAging()

      expect(response).toStrictEqual({
        asOf: '2026-03-10T12:00:00.000Z',
        rails: [
          {
            rail: RailName.Sepa,
            currency: Currency.Eur,
            buckets: [
              { bucket: SuspenseAgeBucket.UnderOneHour, count: 0, amount: 0n },
              { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 1, amount: 1_000n },
              { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 0, amount: 0n },
              { bucket: SuspenseAgeBucket.OverSevenDays, count: 0, amount: 0n },
            ],
          },
          {
            rail: RailName.Stablecoin,
            currency: Currency.Usdc,
            buckets: [
              { bucket: SuspenseAgeBucket.UnderOneHour, count: 0, amount: 0n },
              { bucket: SuspenseAgeBucket.OneHourToOneDay, count: 0, amount: 0n },
              { bucket: SuspenseAgeBucket.OneDayToSevenDays, count: 0, amount: 0n },
              { bucket: SuspenseAgeBucket.OverSevenDays, count: 0, amount: 0n },
            ],
          },
        ],
      })
    })
    it('measures ages to the injected clock, so a moved clock moves the as-of time the repository gets', async () => {
      const clock = new MockClock(NOW)
      const openSuspense = vi.fn<ReconciliationRepository['openSuspense']>(() => Promise.resolve([]))

      clock.advance(EIGHT_DAYS_MS)
      const response = await setup({ openSuspense }, clock).suspenseAging()

      expect({ asOf: response.asOf, nows: openSuspense.mock.calls.map(([, now]) => now) }).toStrictEqual({
        asOf: '2026-03-18T12:00:00.000Z',
        nows: [new Date('2026-03-18T12:00:00.000Z'), new Date('2026-03-18T12:00:00.000Z')],
      })
    })
  })

  describe('reconciliation', () => {
    it('reads each rail with its own accounts and reports the lines', async () => {
      const railSnapshot = vi.fn<ReconciliationRepository['railSnapshot']>(() =>
        Promise.resolve({
          balances: {
            [ReconciliationCheck.Holds]: toMinorUnits(0n),
            [ReconciliationCheck.RailSettlement]: toMinorUnits(500n),
            [ReconciliationCheck.Suspense]: toMinorUnits(0n),
          },
          payments: [{ status: PaymentStatus.Settled, amount: toMinorUnits(400n), count: 1 }],
        }),
      )

      const response = await setup({ railSnapshot }).reconciliation()

      expect(railSnapshot.mock.calls.map(([rail, accounts]) => [rail, accounts.suspense.name])).toStrictEqual([
        [RailName.Sepa, 'suspense_sepa'],
        [RailName.Stablecoin, 'suspense_stable'],
      ])

      expect(response.rails[1]).toStrictEqual({
        rail: RailName.Stablecoin,
        currency: Currency.Usdc,
        lines: [
          {
            check: ReconciliationCheck.Holds,
            accountName: 'holds_stable',
            ledgerBalance: 0n,
            paymentTotal: 0n,
            paymentCount: 0,
            difference: 0n,
          },
          {
            check: ReconciliationCheck.RailSettlement,
            accountName: 'rail_settlement_stable',
            ledgerBalance: 500n,
            paymentTotal: 400n,
            paymentCount: 1,
            difference: 100n,
          },
          {
            check: ReconciliationCheck.Suspense,
            accountName: 'suspense_stable',
            ledgerBalance: 0n,
            paymentTotal: 0n,
            paymentCount: 0,
            difference: 0n,
          },
        ],
      })
    })
  })
})
