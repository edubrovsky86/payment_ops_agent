import type { OverviewResponse } from '../../../../../contract/api/overviewApi.types'
import type { Role } from '../../../../../contract/auth/session.types'
import { Panel } from '../../../../components/ui/Panel'
import { summarizeSuspense } from '../../overviewSummary'
import { SuspenseBalanceCard } from '../SuspenseBalanceCard'
import { SuspenseIndicator } from '../SuspenseIndicator'

const TITLE = 'Suspense balance'

/** Each rail's suspense balance, and whether suspense ended where it should. */
export function SuspensePanel({ overview, role }: { overview: OverviewResponse; role: Role }) {
  const summary = summarizeSuspense(overview, role)

  return (
    <Panel title={TITLE}>
      <div className="flex flex-wrap gap-4">
        {overview.suspense.map((entry) => (
          <SuspenseBalanceCard key={entry.rail} entry={entry} />
        ))}
      </div>
      <SuspenseIndicator summary={summary} />
    </Panel>
  )
}
