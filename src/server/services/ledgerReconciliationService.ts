import { AccountRole, RAIL_ACCOUNT_SUFFIX } from '../../payments/paymentPostings'
import { ReconciliationCheck } from '../../../contract/api/ledgerApi'
import { RailName } from '../../../contract/rails/railTypes'
import { bucketSuspenseByAge, reconcileRail } from '../../ledger/reconciliation'

import type { LedgerAccount, LedgerReader } from '../../ledger/ledger'
import type { RailAccounts } from '../../ledger/reconciliation'
import type { ReconciliationRepository } from '../../ledger/reconciliationRepository'
import type { Clock } from '../../clock/clock'
import type { RailReconciliation, ReconciliationResponse, SuspenseAgingResponse } from '../../../contract/api/ledgerApi'

/** The account role each check reads. */
const CHECK_ACCOUNT_ROLE: Readonly<Record<ReconciliationCheck, AccountRole>> = {
  [ReconciliationCheck.Holds]: AccountRole.Holds,
  [ReconciliationCheck.RailSettlement]: AccountRole.RailSettlement,
  [ReconciliationCheck.Suspense]: AccountRole.Suspense,
}

/** Dependencies of `LedgerReconciliationService`. */
export interface LedgerReconciliationDeps {
  readonly accounts: LedgerReader
  readonly reads: ReconciliationRepository
  readonly clock: Clock
}

/**
 * Reads the suspense ageing and settlement reconciliation views, per rail. Both are aggregates over every case
 * (compliance included, as the account balances are), so every role sees them.
 */
export class LedgerReconciliationService {
  constructor(private readonly _deps: LedgerReconciliationDeps) {}

  /** Each rail's open suspense by how long it has sat there, measured from the clock's now. */
  public async suspenseAging(): Promise<SuspenseAgingResponse> {
    const now = this._deps.clock.now()

    const rails = await Promise.all(
      Object.values(RailName).map(async (rail) => {
        const account = await this._account(rail, ReconciliationCheck.Suspense)
        const holdings = await this._deps.reads.openSuspense(account.id, now)

        return { rail, currency: account.currency, buckets: bucketSuspenseByAge(holdings) }
      }),
    )

    return { asOf: now.toISOString(), rails }
  }

  /** Each rail's holds, settlement and suspense balances against the payments that should account for them. */
  public async reconciliation(): Promise<ReconciliationResponse> {
    const asOf = this._deps.clock.now().toISOString()
    const rails = await Promise.all(Object.values(RailName).map((rail) => this._reconcile(rail)))

    return { asOf, rails }
  }

  private async _reconcile(rail: RailName): Promise<RailReconciliation> {
    const [holds, railSettlement, suspense] = await Promise.all([
      this._account(rail, ReconciliationCheck.Holds),
      this._account(rail, ReconciliationCheck.RailSettlement),
      this._account(rail, ReconciliationCheck.Suspense),
    ])

    const accounts: RailAccounts = {
      [ReconciliationCheck.Holds]: holds,
      [ReconciliationCheck.RailSettlement]: railSettlement,
      [ReconciliationCheck.Suspense]: suspense,
    }

    const snapshot = await this._deps.reads.railSnapshot(rail, accounts)

    return { rail, currency: holds.currency, lines: reconcileRail(accounts, snapshot) }
  }

  private _account(rail: RailName, check: ReconciliationCheck): Promise<LedgerAccount> {
    return this._deps.accounts.getAccountByName(`${CHECK_ACCOUNT_ROLE[check]}_${RAIL_ACCOUNT_SUFFIX[rail]}`)
  }
}
