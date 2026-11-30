import { RAIL_ACCOUNT_SUFFIX } from '../../payments'
import { RailName } from '../../../contract/rails/railName'
import { CaseRoute } from '../../../contract/cases/caseRoute'
import { hiddenRouteFor } from './caseVisibility'

import type { CaseRepository } from '../../cases/caseRepository'
import type { LedgerReader } from '../../ledger/ledgerReader'
import type { OverviewResponse } from '../../../contract/api/overviewApi'
import type { Session } from '../../../contract/auth/sessionApi'

/** Reads the overview page: suspense balances and case counts. */
export interface OverviewReader {
  /** The overview as the signed-in user may see it: `ops` counts no compliance cases, only how many there are. */
  overview(session: Session): Promise<OverviewResponse>
}

/** `OverviewReader` over the case queue and the ledger. */
export class OverviewService implements OverviewReader {
  constructor(
    private readonly _cases: Pick<CaseRepository, 'countByStatus' | 'countByRoute'>,
    private readonly _ledger: Pick<LedgerReader, 'getAccountByName' | 'getBalance'>,
  ) {}

  public async overview(session: Session): Promise<OverviewResponse> {
    const excludeRoute = hiddenRouteFor(session.role)

    const [suspense, caseCounts, complianceCaseCount] = await Promise.all([
      this._suspenseBalances(),
      this._cases.countByStatus(excludeRoute === undefined ? {} : { excludeRoute }),
      this._cases.countByRoute(CaseRoute.Compliance),
    ])

    return { suspense, caseCounts, complianceCaseCount }
  }

  private _suspenseBalances(): Promise<OverviewResponse['suspense']> {
    return Promise.all(
      Object.values(RailName).map(async (rail) => {
        const account = await this._ledger.getAccountByName(`suspense_${RAIL_ACCOUNT_SUFFIX[rail]}`)
        const balance = await this._ledger.getBalance(account.id)

        return { rail, currency: balance.currency, balance: balance.amount }
      }),
    )
  }
}
