import type { LedgerReader } from '../../ledger/ledgerReader'
import type { LedgerTransaction } from '../../ledger/ledgerTypes'
import type { AccountsResponse, TransactionsResponse, TransactionView } from '../../types/ledgerApi'
import type { CaseId } from '../../types/entityIds'

/** The most transactions the explorer shows, newest first. */
export const LEDGER_TRANSACTION_LIMIT = 200

/** Reads the ledger explorer. */
export interface LedgerViews {
  /** Every account with its balance. */
  accounts(): Promise<AccountsResponse>
  /** The newest transactions, or only those a case posted. */
  transactions(filter: { readonly caseId?: CaseId }): Promise<TransactionsResponse>
}

/** `LedgerViews` over the ledger reader. */
export class LedgerViewService implements LedgerViews {
  constructor(private readonly _ledger: Pick<LedgerReader, 'listAccounts' | 'getBalance' | 'listTransactions'>) {}

  public async accounts(): Promise<AccountsResponse> {
    const accounts = await this._ledger.listAccounts()
    const views = await Promise.all(
      accounts.map(async (account) => ({
        id: account.id,
        name: account.name,
        kind: account.kind,
        currency: account.currency,
        balance: (await this._ledger.getBalance(account.id)).amount,
      })),
    )
    return { accounts: views }
  }

  public async transactions(filter: { readonly caseId?: CaseId }): Promise<TransactionsResponse> {
    const [accounts, transactions] = await Promise.all([
      this._ledger.listAccounts(),
      this._ledger.listTransactions({ limit: LEDGER_TRANSACTION_LIMIT }),
    ])
    const names = new Map(accounts.map((account) => [account.id, account.name]))
    const wanted = transactions.filter((tx) => filter.caseId === undefined || tx.reference.caseId === filter.caseId)
    return { transactions: wanted.map((tx) => toTransactionView(tx, names)) }
  }
}

function toTransactionView(tx: LedgerTransaction, names: ReadonlyMap<string, string>): TransactionView {
  return {
    id: tx.id,
    reason: tx.reason,
    reversesId: tx.reversesId,
    caseId: tx.reference.caseId ?? null,
    createdAt: tx.createdAt.toISOString(),
    entries: tx.entries.map((entry) => ({
      accountName: names.get(entry.accountId) ?? entry.accountId,
      amount: entry.amount,
      currency: entry.currency,
    })),
  }
}
