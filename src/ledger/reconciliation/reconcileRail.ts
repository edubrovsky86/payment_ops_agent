import { ReconciliationCheck } from '../../../contract/api/ledgerApi.types'
import { UnreachableError } from '../../../contract/errors/app.errors'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { toMinorUnits } from '../../../contract/money/minorUnits'

import type { ReconciliationLine } from '../../../contract/api/ledgerApi.types'
import type { MinorUnits } from '../../../contract/money/minorUnits'
import type { LedgerAccount } from '../shared/ledger.types'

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
