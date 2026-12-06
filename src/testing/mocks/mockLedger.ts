import { ConflictError, NotFoundError, ValidationError } from '../../../contract/errors/app.errors'
import type {
  LedgerReader,
  AccountBalance,
  LedgerAccount,
  LedgerEntry,
  LedgerTransaction,
  LedgerWriter,
  ListTransactionsOptions,
  TransactionFilter,
  PostTransactionRequest,
  ReverseTransactionRequest,
} from '../../ledger/shared/ledger.types'
import type { Transaction } from 'kysely'

import type { DB } from '../../db'
import type { Clock } from '../../clock'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import type { AccountId, TransactionId } from '../../../contract/ids/entityIds.types'
import { transactionIdSchema } from '../../../contract/ids/entityIds.types'
import type { Money } from '../../../contract/money/money'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { attempt } from './attempt'

const MIN_ENTRIES = 2

function sameEntry(left: LedgerEntry, right: LedgerEntry | undefined): boolean {
  return (
    right !== undefined &&
    left.accountId === right.accountId &&
    left.amount === right.amount &&
    left.currency === right.currency
  )
}

/** Compares names byte by byte, as Postgres's "C" collation does (`listAccountBalances` orders that way). */
function byteOrder(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** In-memory ledger that enforces the same rules as the database: balanced, one currency, idempotent keys. */
export class MockLedger implements LedgerWriter, LedgerReader {
  constructor(private readonly _clock: Clock) {}

  /**
   * Adds an account, as the seed does for the real ledger.
   * @param account - the account to add
   */
  public addAccount(account: LedgerAccount): void {
    this._accounts.set(account.id, account)
  }

  public withTransaction(_trx: Transaction<DB>): LedgerWriter {
    return this
  }

  public post(request: PostTransactionRequest): Promise<LedgerTransaction> {
    return attempt(() => this._post(request, null))
  }

  public reverse(request: ReverseTransactionRequest): Promise<LedgerTransaction> {
    return attempt(() => {
      const original = this._findTransaction(request.transactionId)

      const reversal: PostTransactionRequest = {
        entries: original.entries.map((entry) => ({ ...entry, amount: toMinorUnits(0n - entry.amount) })),
        idempotencyKey: request.idempotencyKey,
        reason: LedgerReason.Reversal,
        reference: original.reference,
      }

      if (!this._byKey.has(request.idempotencyKey)) this._assertReversible(original)

      return this._post(reversal, original.id)
    })
  }

  public getBalance(accountId: AccountId): Promise<Money> {
    return attempt(() => {
      const account = this._findAccount(accountId)

      const sum = this._transactions
        .flatMap((transaction) => transaction.entries)
        .filter((entry) => entry.accountId === accountId)
        .reduce((total, entry) => total + entry.amount, 0n)

      return { amount: toMinorUnits(sum), currency: account.currency }
    })
  }

  public getAccount(accountId: AccountId): Promise<LedgerAccount> {
    return attempt(() => this._findAccount(accountId))
  }

  public getAccountByName(name: string): Promise<LedgerAccount> {
    return attempt(() => {
      const account = [...this._accounts.values()].find((candidate) => candidate.name === name)
      if (!account) throw new NotFoundError(`Account not found: ${name}`)

      return account
    })
  }

  public listAccounts(): Promise<readonly LedgerAccount[]> {
    return attempt(() => [...this._accounts.values()])
  }

  public async listAccountBalances(): Promise<readonly AccountBalance[]> {
    const accounts = [...this._accounts.values()].sort((a, b) => byteOrder(a.name, b.name))

    return Promise.all(
      accounts.map(async (account) => ({ ...account, balance: (await this.getBalance(account.id)).amount })),
    )
  }

  public getTransaction(transactionId: TransactionId): Promise<LedgerTransaction> {
    return attempt(() => this._findTransaction(transactionId))
  }

  public listTransactions(options: ListTransactionsOptions): Promise<readonly LedgerTransaction[]> {
    const offset = options.offset ?? 0

    return attempt(() => this._matching(options).slice(offset, offset + options.limit))
  }

  public countTransactions(options: TransactionFilter): Promise<number> {
    return attempt(() => this._matching(options).length)
  }

  /** The transactions that match, newest first. The mock knows no cases, so it ignores `excludeCaseRoute`. */
  private _matching(filter: TransactionFilter): LedgerTransaction[] {
    return [...this._transactions]
      .reverse()
      .filter((tx) => filter.caseId === undefined || tx.reference.caseId === filter.caseId)
  }

  private _post(request: PostTransactionRequest, reversesId: TransactionId | null): LedgerTransaction {
    const existing = this._byKey.get(request.idempotencyKey)
    if (existing) return this._replay(existing, request, reversesId)

    this._validate(request.entries)

    const transaction: LedgerTransaction = {
      id: transactionIdSchema.parse(`tx-${this._transactions.length + 1}`),
      idempotencyKey: request.idempotencyKey,
      reason: request.reason,
      reversesId,
      reference: { ...request.reference },
      createdAt: this._clock.now(),
      entries: request.entries.map((entry) => ({ ...entry })),
    }

    this._transactions.push(transaction)
    this._byKey.set(transaction.idempotencyKey, transaction)

    return transaction
  }

  private _replay(
    existing: LedgerTransaction,
    request: PostTransactionRequest,
    reversesId: TransactionId | null,
  ): LedgerTransaction {
    const same =
      existing.reason === request.reason &&
      existing.reversesId === reversesId &&
      existing.entries.length === request.entries.length &&
      existing.entries.every((entry, index) => sameEntry(entry, request.entries[index]))

    if (!same) throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)

    return existing
  }

  private _assertReversible(original: LedgerTransaction): void {
    if (original.reversesId !== null) throw new ConflictError('A reversal cannot be reversed')
    if (this._transactions.some((transaction) => transaction.reversesId === original.id)) {
      throw new ConflictError('Transaction is already reversed')
    }
  }

  private _validate(entries: readonly LedgerEntry[]): void {
    if (entries.length < MIN_ENTRIES) throw new ValidationError('A transaction needs at least two entries')

    const currencies = new Set(entries.map((entry) => entry.currency))
    if (currencies.size > 1) throw new ValidationError('A transaction has one currency')

    for (const entry of entries) {
      if (this._findAccount(entry.accountId).currency !== entry.currency) {
        throw new ValidationError('An entry must be in its account currency')
      }
    }

    if (entries.reduce((total, entry) => total + entry.amount, 0n) !== 0n) {
      throw new ValidationError('Entries must sum to zero')
    }
  }

  private _findAccount(accountId: AccountId): LedgerAccount {
    const account = this._accounts.get(accountId)
    if (!account) throw new NotFoundError(`Account not found: ${accountId}`)

    return account
  }

  private _findTransaction(transactionId: TransactionId): LedgerTransaction {
    const transaction = this._transactions.find((candidate) => candidate.id === transactionId)
    if (!transaction) throw new NotFoundError(`Transaction not found: ${transactionId}`)

    return transaction
  }

  private readonly _accounts = new Map<AccountId, LedgerAccount>()
  private readonly _transactions: LedgerTransaction[] = []
  private readonly _byKey = new Map<string, LedgerTransaction>()
}
