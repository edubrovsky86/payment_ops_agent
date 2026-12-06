import { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { type OverviewResponse } from '../../../../../contract/api/overviewApi.types'
import { CaseCountItem } from './CaseCountItem'

const LABEL = 'Cases by status'

const STATUSES = Object.values(CaseStatus)

/** Number of cases in each status. A status the queue has a tab for links to it. */
export function CaseCountStrip({ counts }: { counts: OverviewResponse['caseCounts'] }) {
  return (
    <dl aria-label={LABEL} className="flex flex-wrap gap-6">
      {STATUSES.map((status) => (
        <CaseCountItem key={status} status={status} count={counts[status] ?? 0} />
      ))}
    </dl>
  )
}
