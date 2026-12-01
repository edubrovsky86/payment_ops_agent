import type { OverviewResponse } from '../../../../contract/api'
import type { Role } from '../../../../contract/auth/session'
import { Panel } from '../../../components/ui/Panel'
import { hiddenComplianceCases, summarizeSuspense } from '../overviewSummary'
import { CaseCountStrip } from './CaseCountStrip'
import { DemoBatchControl } from './DemoBatchControl'
import { SuspenseBalanceCard } from './SuspenseBalanceCard'
import { SuspenseIndicator } from './SuspenseIndicator'

/** The overview as the role sees it: suspense balances, case counts and the demo controls. */
export function OverviewPanels({ overview, role }: { overview: OverviewResponse; role: Role }) {
  const hidden = hiddenComplianceCases(overview, role)

  return (
    <>
      <Panel title="Suspense balance">
        <div className="mb-3 flex flex-wrap gap-4">
          {overview.suspense.map((entry) => (
            <SuspenseBalanceCard key={entry.rail} entry={entry} />
          ))}
        </div>
        <SuspenseIndicator summary={summarizeSuspense(overview, role)} />
      </Panel>
      <Panel title="Cases">
        <CaseCountStrip counts={overview.caseCounts} />
        {hidden > 0 ? (
          <p className="my-3.25 text-sm text-muted">{hidden} cases with compliance are not shown for your role.</p>
        ) : null}
      </Panel>
      <Panel title="Demo">
        <DemoBatchControl />
      </Panel>
    </>
  )
}
