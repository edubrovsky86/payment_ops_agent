import { sql } from 'kysely'

import { NotFoundError, ValidationError } from '../../../contract/errors/app.errors'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { hydrate, findAccount, transactionConditions } from './ledgerReads'
import { toAccount } from './ledgerRows'
import { postIn } from './ledgerPosting'
import { reverseIn } from './ledgerReversal'

import type { Kysely, Transaction } from 'kysely'
import type { DB } from '../../db'
import type { AccountId, TransactionId } from '../../../contract/ids/entityIds.types'
import type { Money } from '../../../contract/money/money'
import type {
  LedgerReader,
  AccountBalance,
  LedgerAccount,
  LedgerTransaction,
  ListTransactionsOptions,
  TransactionFilter,
  PostTransactionRequest,
  ReverseTransactionRequest,
  LedgerWriter,
} from '../shared/ledger.types'

/** Postgres ledger. Bound to a pool-backed client it runs each call in its own transaction; bound to an open transaction (`withTransaction`) it joins that one. */
export class LedgerRepository implements LedgerWriter, LedgerReader {
  constructor(private readonly _db: Kysely<DB>) {}

  public withTransaction(trx: Transaction<DB>): LedgerWriter {
    return new LedgerRepository(trx)
  }

  public post(request: PostTransactionRequest): Promise<LedgerTransaction> {
    if (request.reason === LedgerReason.Reversal) {
      return Promise.reject(new ValidationError('A reversal is posted with reverse()'))
    }
    return this._inTransaction((trx) => postIn(trx, request, null))
  }

  public reverse(request: ReverseTransactionRequest): Promise<LedgerTransaction> {
    return this._inTransaction((trx) => reverseIn(trx, request))
  }

  public async getBalance(accountId: AccountId): Promise<Money> {
    const account = await findAccount(this._db, accountId)

    const row = await this._db
      .selectFrom('ledger_entries')
      .select((eb) => eb.fn.sum<bigint>('amount').as('total'))
      .where('account_id', '=', accountId)
      .executeTakeFirstOrThrow()

    return { amount: toMinorUnits(BigInt(row.total ?? 0n)), currency: account.currency }
  }

  public getAccount(accountId: AccountId): Promise<LedgerAccount> {
    return findAccount(this._db, accountId)
  }

  public async getAccountByName(name: string): Promise<LedgerAccount> {
    const row = await this._db.selectFrom('accounts').selectAll().where('name', '=', name).executeTakeFirst()
    if (!row) throw new NotFoundError(`Account not found: ${name}`)

    return toAccount(row)
  }

  public async listAccounts(): Promise<readonly LedgerAccount[]> {
    const rows = await this._db.selectFrom('accounts').selectAll().orderBy('name').execute()
    return rows.map(toAccount)
  }

  public async listAccountBalances(): Promise<readonly AccountBalance[]> {
    const rows = await this._db
      .selectFrom('accounts')
      .leftJoin('ledger_entries', 'ledger_entries.account_id', 'accounts.id')
      .selectAll('accounts')
      .select((eb) => eb.fn.sum<bigint>('ledger_entries.amount').as('total'))
      .groupBy('accounts.id')
      // Byte order, the same on every database collation (and in the mock).
      .orderBy(sql`accounts.name collate "C"`)
      .execute()

    return rows.map((row) => ({ ...toAccount(row), balance: toMinorUnits(BigInt(row.total ?? 0n)) }))
  }

  public async getTransaction(transactionId: TransactionId): Promise<LedgerTransaction> {
    const row = await this._db
      .selectFrom('ledger_transactions')
      .selectAll()
      .where('id', '=', transactionId)
      .executeTakeFirst()

    if (!row) throw new NotFoundError(`Transaction not found: ${transactionId}`)

    const [transaction] = await hydrate(this._db, [row])

    return transaction as LedgerTransaction
  }

  public async listTransactions(options: ListTransactionsOptions): Promise<readonly LedgerTransaction[]> {
    const rows = await this._db
      .selectFrom('ledger_transactions')
      .selectAll()
      .where((eb) => eb.and(transactionConditions(eb, options)))
      .orderBy('seq', 'desc')
      .limit(options.limit)
      .offset(options.offset ?? 0)
      .execute()

    return hydrate(this._db, rows)
  }

  public async countTransactions(options: TransactionFilter): Promise<number> {
    const row = await this._db
      .selectFrom('ledger_transactions')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) => eb.and(transactionConditions(eb, options)))
      .executeTakeFirstOrThrow()

    return Number(row.total)
  }

  private _inTransaction<T>(work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    return this._db.isTransaction ? work(this._db as Transaction<DB>) : this._db.transaction().execute(work)
  }
}
