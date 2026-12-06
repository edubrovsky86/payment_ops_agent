import type { Transaction } from 'kysely'

import type { DB } from '../../db'
import type { AccountKind, LedgerReason } from '../../../contract/ledger/ledger.enums'
import type { AccountId, CaseId, PaymentId, ProposalId, TransactionId } from '../../../contract/ids/entityIds.types'
import type { Currency } from '../../../contract/money/currency'
import type { MinorUnits } from '../../../contract/money/minorUnits'
import type { Money } from '../../../contract/money/money'

/** Posts balanced transactions. The only way money moves. */
export interface LedgerWriter {
  /**
   * Binds the writer to an open database transaction, so the entries commit or roll back together with the
   * caller's other writes (case status, approval, audit entry). The mock returns itself.
   * @param trx - the open transaction
   * @returns a writer whose `post` and `reverse` run inside `trx`
   */
  withTransaction(trx: Transaction<DB>): LedgerWriter

  /**
   * Posts one transaction atomically. Repeating an `idempotencyKey` returns the original transaction.
   * @param request - entries (summing to zero, in one currency), reason and idempotency key
   * @returns the posted transaction
   */
  post(request: PostTransactionRequest): Promise<LedgerTransaction>

  /**
   * Posts the opposite entries of an earlier transaction, linked to it with `reversesId`.
   * @param request - the transaction to reverse and an idempotency key
   * @returns the reversing transaction
   */
  reverse(request: ReverseTransactionRequest): Promise<LedgerTransaction>
}

/** Reads accounts, balances and transactions. Balances are always the `SUM` of entries. */
export interface LedgerReader {
  /**
   * Sums an account's entries.
   * @param accountId - the account
   * @returns the balance in the account's currency
   */
  getBalance(accountId: AccountId): Promise<Money>

  /**
   * Looks an account up by id.
   * @param accountId - the account
   * @returns the account
   */
  getAccount(accountId: AccountId): Promise<LedgerAccount>

  /**
   * Looks a system account up by its name, for example `suspense_sepa`.
   * @param name - the account name
   * @returns the account
   */
  getAccountByName(name: string): Promise<LedgerAccount>

  /** Lists every account. */
  listAccounts(): Promise<readonly LedgerAccount[]>

  /** Lists every account with its balance, by name, in one read (not one per account). */
  listAccountBalances(): Promise<readonly AccountBalance[]>

  /**
   * Looks a transaction up by id.
   * @param transactionId - the transaction
   * @returns the transaction with its entries
   */
  getTransaction(transactionId: TransactionId): Promise<LedgerTransaction>

  /**
   * Lists transactions, newest first.
   * @param options - `limit` caps the number returned, `offset` skips that many first
   * @returns the transactions with their entries
   */
  listTransactions(options: ListTransactionsOptions): Promise<readonly LedgerTransaction[]>

  /**
   * Counts the transactions `listTransactions` would page through with the same filters.
   * @param options - the filters (no limit or offset)
   * @returns how many there are
   */
  countTransactions(options: TransactionFilter): Promise<number>
}

/** Input of `LedgerWriter.post`. */
export interface PostTransactionRequest {
  readonly entries: readonly LedgerEntry[]
  readonly idempotencyKey: string
  readonly reason: LedgerReason
  readonly reference?: LedgerReference
}

/** Input of `LedgerWriter.reverse`. */
export interface ReverseTransactionRequest {
  readonly transactionId: TransactionId
  readonly idempotencyKey: string
}

/** Options of `LedgerReader.listTransactions`: the filters, and which page. */
export interface ListTransactionsOptions extends TransactionFilter {
  readonly limit: number
  /** How many of the newest to skip, for a later page. */
  readonly offset?: number
}

/** Which transactions a list or count covers. */
export interface TransactionFilter {
  /** Only the transactions that belong to this case. */
  readonly caseId?: CaseId
  /**
   * Leaves out the transactions of cases on this route (a `cases.route` value), whether they reference the case or only its payment (hold
   * and failure postings). The mock ledger knows no cases, so it ignores this option.
   */
  readonly excludeCaseRoute?: string
}

/** A posted transaction. Never changed or deleted. */
export interface LedgerTransaction {
  readonly id: TransactionId
  readonly idempotencyKey: string
  readonly reason: LedgerReason
  readonly reversesId: TransactionId | null
  readonly reference: LedgerReference
  readonly createdAt: Date
  readonly entries: readonly LedgerEntry[]
}

/** The payment and case a transaction belongs to, so a case can link to its ledger transactions. */
export interface LedgerReference {
  readonly paymentId?: PaymentId
  readonly caseId?: CaseId
}

/** A signed amount on one account. Negative leaves the account, positive enters it. */
export interface LedgerEntry {
  readonly accountId: AccountId
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** An account of the ledger. Every account has one currency. */
export interface LedgerAccount {
  readonly id: AccountId
  readonly name: string
  readonly kind: AccountKind
  readonly currency: Currency
}

/** An account with its balance: the `SUM` of its entries, in the account's currency. */
export interface AccountBalance extends LedgerAccount {
  readonly balance: MinorUnits
}

/** Builds the idempotency keys of src/ledger/README.md, so every module derives them the same way. */
export const LedgerKey = {
  hold: (paymentId: PaymentId): string => `payment:${paymentId}:hold`,
  release: (paymentId: PaymentId): string => `payment:${paymentId}:release`,
  settle: (paymentId: PaymentId): string => `payment:${paymentId}:settle`,
  fail: (paymentId: PaymentId): string => `payment:${paymentId}:fail`,
  return: (paymentId: PaymentId): string => `payment:${paymentId}:return`,
  proposalPost: (proposalId: ProposalId): string => `proposal:${proposalId}:post`,
  reversal: (transactionId: TransactionId): string => `reversal:${transactionId}`,
} as const
