import { NotFoundError } from '../../../contract/errors/app.errors'
import { canSeeRoute, hiddenRouteFor } from '../role-access'

import type { CaseStore } from '../../cases'
import type { Session } from '../../../contract/auth/session.types'
import type { LedgerReader, LedgerTransaction } from '../../ledger'
import type { AccountsResponse, TransactionsResponse, TransactionView } from '../../../contract/api/ledger-api.types'
import type { CaseId } from '../../../contract/ids/entity-ids.types'

/** Transactions on one page of the explorer: a screenful, small enough to load at once. */
const LEDGER_PAGE_SIZE = 50

function toTransactionView(tx: LedgerTransaction, names: ReadonlyMap<string, string>): TransactionView {
  return {
    id: tx.id,
    reason: tx.reason,
    reversesId: tx.reversesId,
    caseId: tx.reference.caseId ?? null,
    createdAt: tx.createdAt.toISOString(),
    entries: tx.entries.map((entry) => ({
      accountId: entry.accountId,
      accountName: names.get(entry.accountId) ?? entry.accountId,
      amount: entry.amount,
      currency: entry.currency,
    })),
  }
}

/**
 * Reads the ledger explorer. Accounts and their balances are aggregates (system accounts such as suspense include
 * the money of compliance cases, as the overview does) and are shown to every role. Transactions of compliance
 * cases are shown to `compliance` only.
 */
export class LedgerViewService {
  constructor(
    private readonly _ledger: LedgerReader,
    private readonly _cases: CaseStore,
  ) {}

  /** Every account with its balance. */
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

  /**
   * One page of the transactions, newest first, or only those a case posted, with how many there are in all.
   * @throws NotFoundError when `caseId` names a case that does not exist or the role may not see
   */
  public async transactions(
    filter: { readonly caseId?: CaseId; readonly page?: number },
    session: Session,
  ): Promise<TransactionsResponse> {
    const excludeCaseRoute = hiddenRouteFor(session.role)

    if (filter.caseId !== undefined) await this._assertVisible(filter.caseId, session)

    const page = filter.page ?? 1
    const which = {
      ...(filter.caseId === undefined ? {} : { caseId: filter.caseId }),
      ...(excludeCaseRoute === undefined ? {} : { excludeCaseRoute }),
    }

    const [accounts, transactions, total] = await Promise.all([
      this._ledger.listAccounts(),
      this._ledger.listTransactions({ ...which, limit: LEDGER_PAGE_SIZE, offset: (page - 1) * LEDGER_PAGE_SIZE }),
      this._ledger.countTransactions(which),
    ])

    const names = new Map(accounts.map((account) => [account.id, account.name]))

    return {
      transactions: transactions.map((tx) => toTransactionView(tx, names)),
      total,
      page,
      pageSize: LEDGER_PAGE_SIZE,
    }
  }

  private async _assertVisible(caseId: CaseId, session: Session): Promise<void> {
    const record = await this._cases.findCase(caseId)

    if (record === undefined || !canSeeRoute(session.role, record.route)) {
      throw new NotFoundError(`Case not found: ${caseId}`)
    }
  }
}
