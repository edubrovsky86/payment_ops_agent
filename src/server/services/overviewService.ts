import { RAIL_ACCOUNT_SUFFIX } from '../../payments/paymentPostings'
import { RailName } from '../../../contract/rails/railTypes'
import { CaseRoute } from '../../../contract/cases/caseEnums'
import { hiddenRouteFor } from '../roleAccess'

import type { CaseStore } from '../../cases/caseStore'
import type { LedgerReader } from '../../ledger/ledger'
import type { OverviewResponse } from '../../../contract/api/overviewApi'
import type { Session } from '../../../contract/auth/session'

/** Reads the overview page: suspense balances and case counts. */
export class OverviewService {
  constructor(
    private readonly _cases: CaseStore,
    private readonly _ledger: LedgerReader,
  ) {}

  /** The overview as the signed-in user may see it: `ops` counts no compliance cases, only how many there are. */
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
