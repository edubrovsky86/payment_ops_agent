import { NotFoundError } from '../../../contract/errors/app.errors'
import { accountIdSchema } from '../../../contract/ids/entityIds.types'
import { toTransaction, toAccount } from './ledgerRows'

import type { Expression, ExpressionBuilder, Kysely, Selectable, SqlBool } from 'kysely'
import type { DB, LedgerTransactions } from '../../db'
import type { AccountId, TransactionId } from '../../../contract/ids/entityIds.types'
import type { LedgerAccount, LedgerTransaction, TransactionFilter } from '../shared/ledger.types'

type Queryable = Kysely<DB>

export async function hydrate(
  db: Queryable,
  rows: readonly Selectable<LedgerTransactions>[],
): Promise<LedgerTransaction[]> {
  if (rows.length === 0) return []

  const entryRows = await db
    .selectFrom('ledger_entries')
    .selectAll()
    .where(
      'transaction_id',
      'in',
      rows.map((row) => row.id),
    )
    .orderBy('id')
    .execute()

  return rows.map((row) =>
    toTransaction(
      row,
      entryRows.filter((entry) => entry.transaction_id === row.id),
    ),
  )
}

export async function findByKey(db: Queryable, idempotencyKey: string): Promise<LedgerTransaction | undefined> {
  const row = await db
    .selectFrom('ledger_transactions')
    .selectAll()
    .where('idempotency_key', '=', idempotencyKey)
    .executeTakeFirst()

  if (!row) return undefined

  const [transaction] = await hydrate(db, [row])

  return transaction
}

export async function findAccounts(
  db: Queryable,
  accountIds: readonly AccountId[],
): Promise<Map<AccountId, LedgerAccount>> {
  const ids = [...new Set(accountIds)]
  if (ids.length === 0) return new Map()

  const rows = await db.selectFrom('accounts').selectAll().where('id', 'in', ids).execute()
  const accounts = new Map(rows.map((row) => [accountIdSchema.parse(row.id), toAccount(row)]))
  const missing = ids.find((id) => !accounts.has(id))
  if (missing) throw new NotFoundError(`Account not found: ${missing}`)

  return accounts
}

export async function findByKeyOrThrow(db: Queryable, idempotencyKey: string): Promise<LedgerTransaction> {
  const transaction = await findByKey(db, idempotencyKey)
  if (!transaction) throw new NotFoundError(`Transaction not found for key: ${idempotencyKey}`)

  return transaction
}

export async function loadTransaction(db: Queryable, transactionId: TransactionId): Promise<LedgerTransaction> {
  const row = await db
    .selectFrom('ledger_transactions')
    .selectAll()
    .where('id', '=', transactionId)
    .executeTakeFirstOrThrow()

  const [transaction] = await hydrate(db, [row])

  return transaction as LedgerTransaction
}

export async function findAccount(db: Queryable, accountId: AccountId): Promise<LedgerAccount> {
  const row = await db.selectFrom('accounts').selectAll().where('id', '=', accountId).executeTakeFirst()
  if (!row) throw new NotFoundError(`Account not found: ${accountId}`)

  return toAccount(row)
}

/**
 * The conditions of a transaction filter. A hidden route leaves out the transactions of its cases, whether they
 * reference the case or only its payment (hold and failure postings).
 */
export function transactionConditions(
  eb: ExpressionBuilder<DB, 'ledger_transactions'>,
  filter: TransactionFilter,
): Expression<SqlBool>[] {
  const conditions: Expression<SqlBool>[] = []
  const hiddenRoute = filter.excludeCaseRoute

  if (filter.caseId !== undefined) conditions.push(eb('case_id', '=', filter.caseId))
  if (hiddenRoute !== undefined) {
    // Two NOT EXISTS, not one with an OR: each probes one unique index (cases.id, cases.payment_id) instead of
    // scanning the hidden route's cases for every transaction.
    conditions.push(
      eb.not(
        eb.exists(
          eb
            .selectFrom('cases')
            .select('cases.id')
            .where('cases.route', '=', hiddenRoute)
            .whereRef('cases.id', '=', 'ledger_transactions.case_id'),
        ),
      ),
      eb.not(
        eb.exists(
          eb
            .selectFrom('cases')
            .select('cases.id')
            .where('cases.route', '=', hiddenRoute)
            .whereRef('cases.payment_id', '=', 'ledger_transactions.payment_id'),
        ),
      ),
    )
  }

  return conditions
}
