import { z } from 'zod'

import { ConflictError, NotFoundError, ValidationError } from '../../contract/errors/appErrors'
import { accountIdSchema, caseIdSchema, paymentIdSchema, transactionIdSchema } from '../../contract/ids/entityIds'
import { AccountKind, LedgerReason } from '../../contract/ledger/ledgerEnums'
import { currencySchema } from '../../contract/money/currency'
import { toMinorUnits } from '../../contract/money/minorUnits'
import { assertValidEntries, isSameRequest, negateEntries } from './ledgerEntries'

import type { Expression, ExpressionBuilder, Kysely, Selectable, SqlBool, Transaction } from 'kysely'
import type { DB, LedgerEntries, LedgerTransactions, Accounts } from '../db/schema'
import type { AccountId, TransactionId } from '../../contract/ids/entityIds'
import type { Money } from '../../contract/money/money'
import type {
  LedgerReader,
  LedgerAccount,
  LedgerEntry,
  LedgerReference,
  LedgerTransaction,
  ListTransactionsOptions,
  TransactionFilter,
  PostTransactionRequest,
  ReverseTransactionRequest,
  LedgerWriter,
} from './ledger'

type Queryable = Kysely<DB>

const accountKindSchema = z.enum(AccountKind)
const ledgerReasonSchema = z.enum(LedgerReason)

function toReference(row: Selectable<LedgerTransactions>): LedgerReference {
  return {
    ...(row.payment_id === null ? {} : { paymentId: paymentIdSchema.parse(row.payment_id) }),
    ...(row.case_id === null ? {} : { caseId: caseIdSchema.parse(row.case_id) }),
  }
}

function toEntry(row: Selectable<LedgerEntries>): LedgerEntry {
  return {
    accountId: accountIdSchema.parse(row.account_id),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
  }
}

function toTransaction(
  row: Selectable<LedgerTransactions>,
  entries: readonly Selectable<LedgerEntries>[],
): LedgerTransaction {
  return {
    id: transactionIdSchema.parse(row.id),
    idempotencyKey: row.idempotency_key,
    reason: ledgerReasonSchema.parse(row.reason),
    reversesId: row.reverses_id === null ? null : transactionIdSchema.parse(row.reverses_id),
    reference: toReference(row),
    createdAt: row.created_at,
    entries: entries.map(toEntry),
  }
}

async function hydrate(db: Queryable, rows: readonly Selectable<LedgerTransactions>[]): Promise<LedgerTransaction[]> {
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

async function findByKey(db: Queryable, idempotencyKey: string): Promise<LedgerTransaction | undefined> {
  const row = await db
    .selectFrom('ledger_transactions')
    .selectAll()
    .where('idempotency_key', '=', idempotencyKey)
    .executeTakeFirst()

  if (!row) return undefined

  const [transaction] = await hydrate(db, [row])

  return transaction
}

function replay(
  existing: LedgerTransaction,
  request: PostTransactionRequest,
  reversesId: TransactionId | null,
): LedgerTransaction {
  if (existing.reversesId !== reversesId || !isSameRequest(existing, request)) {
    throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)
  }
  return existing
}

function toAccount(row: Selectable<Accounts>): LedgerAccount {
  return {
    id: accountIdSchema.parse(row.id),
    name: row.name,
    kind: accountKindSchema.parse(row.kind),
    currency: currencySchema.parse(row.currency),
  }
}

async function findAccounts(db: Queryable, accountIds: readonly AccountId[]): Promise<Map<AccountId, LedgerAccount>> {
  const ids = [...new Set(accountIds)]
  if (ids.length === 0) return new Map()

  const rows = await db.selectFrom('accounts').selectAll().where('id', 'in', ids).execute()
  const accounts = new Map(rows.map((row) => [accountIdSchema.parse(row.id), toAccount(row)]))
  const missing = ids.find((id) => !accounts.has(id))
  if (missing) throw new NotFoundError(`Account not found: ${missing}`)

  return accounts
}

async function findByKeyOrThrow(db: Queryable, idempotencyKey: string): Promise<LedgerTransaction> {
  const transaction = await findByKey(db, idempotencyKey)
  if (!transaction) throw new NotFoundError(`Transaction not found for key: ${idempotencyKey}`)

  return transaction
}

async function postIn(
  trx: Transaction<DB>,
  request: PostTransactionRequest,
  reversesId: TransactionId | null,
): Promise<LedgerTransaction> {
  const existing = await findByKey(trx, request.idempotencyKey)
  if (existing) return replay(existing, request, reversesId)

  const accounts = await findAccounts(
    trx,
    request.entries.map((entry) => entry.accountId),
  )

  assertValidEntries(request.entries, accounts)

  const inserted = await trx
    .insertInto('ledger_transactions')
    .values({
      idempotency_key: request.idempotencyKey,
      reason: request.reason,
      reverses_id: reversesId,
      payment_id: request.reference?.paymentId ?? null,
      case_id: request.reference?.caseId ?? null,
    })
    .onConflict((oc) => oc.column('idempotency_key').doNothing())
    .returning('id')
    .executeTakeFirst()

  if (!inserted) return replay(await findByKeyOrThrow(trx, request.idempotencyKey), request, reversesId)

  await trx
    .insertInto('ledger_entries')
    .values(
      request.entries.map((entry) => ({
        transaction_id: inserted.id,
        account_id: entry.accountId,
        amount: entry.amount,
        currency: entry.currency,
      })),
    )
    .execute()

  return findByKeyOrThrow(trx, request.idempotencyKey)
}

async function loadTransaction(db: Queryable, transactionId: TransactionId): Promise<LedgerTransaction> {
  const row = await db
    .selectFrom('ledger_transactions')
    .selectAll()
    .where('id', '=', transactionId)
    .executeTakeFirstOrThrow()

  const [transaction] = await hydrate(db, [row])

  return transaction as LedgerTransaction
}

async function assertReversible(trx: Transaction<DB>, original: LedgerTransaction): Promise<void> {
  if (original.reversesId !== null) throw new ConflictError('A reversal cannot be reversed')

  const reversal = await trx
    .selectFrom('ledger_transactions')
    .select('id')
    .where('reverses_id', '=', original.id)
    .executeTakeFirst()

  if (reversal) throw new ConflictError('Transaction is already reversed')
}

async function reverseIn(trx: Transaction<DB>, request: ReverseTransactionRequest): Promise<LedgerTransaction> {
  const lockedRow = await trx
    .selectFrom('ledger_transactions')
    .select('id')
    .where('id', '=', request.transactionId)
    .forUpdate()
    .executeTakeFirst()

  if (!lockedRow) throw new NotFoundError(`Transaction not found: ${request.transactionId}`)

  const original = await loadTransaction(trx, request.transactionId)

  const reversal: PostTransactionRequest = {
    entries: negateEntries(original.entries),
    idempotencyKey: request.idempotencyKey,
    reason: LedgerReason.Reversal,
    reference: original.reference,
  }

  if (!(await findByKey(trx, request.idempotencyKey))) await assertReversible(trx, original)

  return postIn(trx, reversal, original.id)
}

async function findAccount(db: Queryable, accountId: AccountId): Promise<LedgerAccount> {
  const row = await db.selectFrom('accounts').selectAll().where('id', '=', accountId).executeTakeFirst()
  if (!row) throw new NotFoundError(`Account not found: ${accountId}`)

  return toAccount(row)
}

/**
 * The conditions of a transaction filter. A hidden route leaves out the transactions of its cases, whether they
 * reference the case or only its payment (hold and failure postings).
 */
function transactionConditions(
  eb: ExpressionBuilder<DB, 'ledger_transactions'>,
  filter: TransactionFilter,
): Expression<SqlBool>[] {
  const conditions: Expression<SqlBool>[] = []
  const hiddenRoute = filter.excludeCaseRoute

  if (filter.caseId !== undefined) conditions.push(eb('case_id', '=', filter.caseId))
  if (hiddenRoute !== undefined) {
    conditions.push(
      eb.not(
        eb.exists(
          eb
            .selectFrom('cases')
            .select('cases.id')
            .where('cases.route', '=', hiddenRoute)
            .where((inner) =>
              inner.or([
                inner('cases.id', '=', inner.ref('ledger_transactions.case_id')),
                inner('cases.payment_id', '=', inner.ref('ledger_transactions.payment_id')),
              ]),
            ),
        ),
      ),
    )
  }

  return conditions
}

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
