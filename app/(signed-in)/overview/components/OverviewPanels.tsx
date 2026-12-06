import { CaseStatus } from '../../../../contract/cases/caseEnums.consts'
import { LinkButton } from '../../../components/ui/LinkButton'
import { listHref } from '../../../components/lists/searchFilters'
import type { OverviewResponse } from '../../../../contract/api/overviewApi.types'
import type { Role } from '../../../../contract/auth/session.types'
import { Panel } from '../../../components/ui/Panel'
import { hiddenComplianceCases, summarizeSuspense } from '../overviewSummary'
import { CaseCountStrip } from './CaseCountStrip'
import { DemoBatchControl } from './DemoBatchControl'
import { SuspenseBalanceCard } from './SuspenseBalanceCard'
import { SuspenseIndicator } from './SuspenseIndicator'

/** The overview as the role sees it: the work waiting first, then suspense balances and the demo controls. */
export function OverviewPanels({ overview, role }: { overview: OverviewResponse; role: Role }) {
  const hidden = hiddenComplianceCases(overview, role)

  const needsReview = overview.caseCounts[CaseStatus.NeedsReview]

  return (
    <>
      <Panel title="Cases">
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-lg">
            {needsReview === 0
              ? 'No cases need review.'
              : `${needsReview} ${needsReview === 1 ? 'case needs' : 'cases need'} review.`}
          </p>
          {needsReview > 0 ? (
            <LinkButton href={listHref('/cases', { status: CaseStatus.NeedsReview })} variant="primary">
              Review cases
            </LinkButton>
          ) : null}
        </div>
        <CaseCountStrip counts={overview.caseCounts} />
        {hidden > 0 ? (
          <p className="text-sm text-muted">{hidden} cases with compliance are not shown for your role.</p>
        ) : null}
      </Panel>
      <Panel title="Suspense balance">
        <div className="flex flex-wrap gap-4">
          {overview.suspense.map((entry) => (
            <SuspenseBalanceCard key={entry.rail} entry={entry} />
          ))}
        </div>
        <SuspenseIndicator summary={summarizeSuspense(overview, role)} />
      </Panel>
      <Panel title="Demo">
        <DemoBatchControl />
      </Panel>
    </>
  )
}
