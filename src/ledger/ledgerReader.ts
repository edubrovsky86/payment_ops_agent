import type { AccountId, TransactionId } from '../../contract/ids/entityIds'
import type { Money } from '../../contract/money/money'
import type { LedgerAccount, LedgerTransaction, ListTransactionsOptions } from './ledgerTypes'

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

  /**
   * Looks a transaction up by id.
   * @param transactionId - the transaction
   * @returns the transaction with its entries
   */
  getTransaction(transactionId: TransactionId): Promise<LedgerTransaction>

  /**
   * Lists transactions, newest first.
   * @param options - `limit` caps the number returned
   * @returns the transactions with their entries
   */
  listTransactions(options: ListTransactionsOptions): Promise<readonly LedgerTransaction[]>
}
