import { sql } from 'kysely'
import { z } from 'zod'

import { ReconciliationCheck } from '../../contract/api/ledger-api.types'
import { PaymentStatus } from '../../contract/payments/payment.types'
import { toMinorUnits } from '../../contract/money/minor-units'

import type { Kysely } from 'kysely'
import type { DB } from '../db'
import type { AccountId } from '../../contract/ids/entity-ids.types'
import type { MinorUnits } from '../../contract/money/minor-units'
import type { RailName } from '../../contract/rails/rail-types'
import type { PaymentTotal, RailAccounts, RailSnapshot } from './reconciliation/reconcile-rail'
import type { SuspenseHolding } from './reconciliation/bucket-suspense-by-age'

const paymentStatusSchema = z.enum(PaymentStatus)

/** An account's summed balance, zero when it has no entries. */
function balanceOf(totals: ReadonlyMap<string, bigint>, account: AccountId): MinorUnits {
  return toMinorUnits(totals.get(account) ?? 0n)
}

/** Read-only queries for the suspense ageing and settlement reconciliation views. Balances are summed, never stored. */
export class ReconciliationRepository {
  constructor(private readonly _db: Kysely<DB>) {}

  /**
   * The open money in a suspense account, one holding per failed or returned payment. A failure or return posts
   * with the payment as reference and a fix with its case, so entries are grouped by the case's payment when there
   * is one. A holding that nets to zero is closed and left out. Ages are computed in SQL against `now`, so they
   * follow the injected clock rather than the database's own time.
   * @param suspense - a rail's suspense account
   * @param now - the time ages are measured to (from the injected `Clock`)
   * @returns each open holding with the age of its last entry, oldest first
   */
  public async openSuspense(suspense: AccountId, now: Date): Promise<readonly SuspenseHolding[]> {
    const enteredAt = sql<Date>`coalesce(max(t.created_at) filter (where e.amount > 0), max(t.created_at))`

    const rows = await this._db
      .selectFrom('ledger_entries as e')
      .innerJoin('ledger_transactions as t', 't.id', 'e.transaction_id')
      .leftJoin('cases as c', 'c.id', 't.case_id')
      .select((eb) => [
        eb.fn.sum<bigint>('e.amount').as('amount'),
        sql<bigint>`floor(extract(epoch from (${now}::timestamptz - ${enteredAt})) * 1000)::bigint`.as('age_ms'),
      ])
      .where('e.account_id', '=', suspense)
      .groupBy(sql`coalesce(c.payment_id, t.payment_id)`)
      .having((eb) => eb(eb.fn.sum('e.amount'), '<>', 0))
      .orderBy('age_ms', 'desc')
      .execute()

    return rows.map((row) => ({ amount: toMinorUnits(BigInt(row.amount)), ageMs: Number(row.age_ms) }))
  }

  /**
   * The rail's account balances and its payments summed per status, read in one repeatable-read snapshot so a
   * payment that settles between the reads cannot show up as a false break.
   * @param rail - the rail whose payments are summed
   * @param accounts - the rail's accounts; payments are summed in their currency
   */
  public railSnapshot(rail: RailName, accounts: RailAccounts): Promise<RailSnapshot> {
    const checks = Object.values(ReconciliationCheck)
    const currency = accounts[ReconciliationCheck.Holds].currency

    return this._db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const balanceRows = await trx
          .selectFrom('ledger_entries')
          .select((eb) => ['account_id', eb.fn.sum<bigint>('amount').as('total')])
          .where(
            'account_id',
            'in',
            checks.map((check) => accounts[check].id),
          )
          .groupBy('account_id')
          .execute()

        const paymentRows = await trx
          .selectFrom('payments')
          .select((eb) => ['status', eb.fn.sum<bigint>('amount').as('amount'), eb.fn.countAll<bigint>().as('count')])
          .where('rail', '=', rail)
          .where('currency', '=', currency)
          .groupBy('status')
          .execute()

        const totals = new Map(balanceRows.map((row) => [row.account_id, BigInt(row.total)]))

        const balances = {
          [ReconciliationCheck.Holds]: balanceOf(totals, accounts[ReconciliationCheck.Holds].id),
          [ReconciliationCheck.RailSettlement]: balanceOf(totals, accounts[ReconciliationCheck.RailSettlement].id),
          [ReconciliationCheck.Suspense]: balanceOf(totals, accounts[ReconciliationCheck.Suspense].id),
        }

        const payments: PaymentTotal[] = paymentRows.map((row) => ({
          status: paymentStatusSchema.parse(row.status),
          amount: toMinorUnits(BigInt(row.amount)),
          count: Number(row.count),
        }))

        return { balances, payments }
      })
  }
}
