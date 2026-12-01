import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { type OverviewResponse } from '../../../../contract/api'
import { CASE_STATUS_LABEL } from '../../../components/caseLabels'

/** Number of cases in each status. */
export function CaseCountStrip({ counts }: { counts: OverviewResponse['caseCounts'] }) {
  return (
    <dl aria-label="Cases by status" className="m-0 flex flex-wrap gap-6">
      {Object.values(CaseStatus).map((status) => (
        <div key={status} className="flex flex-col gap-1 text-sm text-muted">
          <dt>{CASE_STATUS_LABEL[status]}</dt>
          <dd className="m-0 text-xl font-bold text-fg">{counts[status] ?? 0}</dd>
        </div>
      ))}
    </dl>
  )
}
