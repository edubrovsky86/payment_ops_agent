import { NotFoundError } from '../../errors'
import { canSeeRoute, hiddenRouteFor } from './caseVisibility'

import type { CaseRepository } from '../../cases/caseRepository'
import type { Session } from '../../../contract/auth/sessionApi'
import type { LedgerReader } from '../../ledger/ledgerReader'
import type { LedgerTransaction } from '../../ledger/ledgerTypes'
import type { AccountsResponse, TransactionsResponse, TransactionView } from '../../../contract/api/ledgerApi'
import type { CaseId } from '../../../contract/ids/entityIds'

/** The most transactions the explorer shows, newest first. */
export const LEDGER_TRANSACTION_LIMIT = 200

/**
 * Reads the ledger explorer. Accounts and their balances are aggregates (system accounts such as suspense include
 * the money of compliance cases, as the overview does) and are shown to every role. Transactions of compliance
 * cases are shown to `compliance` only.
 */
export interface LedgerViews {
  /** Every account with its balance. */
  accounts(): Promise<AccountsResponse>
  /**
   * The newest transactions, or only those a case posted.
   * @throws NotFoundError when `caseId` names a case that does not exist or the role may not see
   */
  transactions(filter: { readonly caseId?: CaseId }, session: Session): Promise<TransactionsResponse>
}

/** `LedgerViews` over the ledger reader. */
export class LedgerViewService implements LedgerViews {
  constructor(
    private readonly _ledger: Pick<LedgerReader, 'listAccounts' | 'getBalance' | 'listTransactions'>,
    private readonly _cases: Pick<CaseRepository, 'findCase'>,
  ) {}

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

  public async transactions(filter: { readonly caseId?: CaseId }, session: Session): Promise<TransactionsResponse> {
    const excludeCaseRoute = hiddenRouteFor(session.role)

    if (filter.caseId !== undefined) await this._assertVisible(filter.caseId, session)

    const [accounts, transactions] = await Promise.all([
      this._ledger.listAccounts(),
      this._ledger.listTransactions({
        limit: LEDGER_TRANSACTION_LIMIT,
        ...(filter.caseId === undefined ? {} : { caseId: filter.caseId }),
        ...(excludeCaseRoute === undefined ? {} : { excludeCaseRoute }),
      }),
    ])

    const names = new Map(accounts.map((account) => [account.id, account.name]))

    return { transactions: transactions.map((tx) => toTransactionView(tx, names)) }
  }

  private async _assertVisible(caseId: CaseId, session: Session): Promise<void> {
    const record = await this._cases.findCase(caseId)

    if (record === undefined || !canSeeRoute(session.role, record.route)) {
      throw new NotFoundError(`Case not found: ${caseId}`)
    }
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
