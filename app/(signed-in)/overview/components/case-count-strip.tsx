import Link from 'next/link'

import { CaseStatus } from '../../../../contract/cases/case-enums.consts'
import { type OverviewResponse } from '../../../../contract/api/overview-api.types'
import { QUEUE_TABS } from '../../cases/case-filters'
import { listHref } from '../../../components/lists/search-filters'
import { CASE_STATUS_LABEL } from '../../../components/labels/case-labels'

/** Number of cases in each status. A status the queue has a tab for links to it. */
export function CaseCountStrip({ counts }: { counts: OverviewResponse['caseCounts'] }) {
  return (
    <dl aria-label="Cases by status" className="flex flex-wrap gap-6">
      {Object.values(CaseStatus).map((status) => (
        <div key={status} className="flex flex-col gap-1 text-sm text-muted">
          <dt>{CASE_STATUS_LABEL[status]}</dt>
          <dd className="text-xl font-bold text-fg">
            {QUEUE_TABS.includes(status) ? (
              <Link
                href={listHref('/cases', { status })}
                aria-label={`${counts[status] ?? 0} ${CASE_STATUS_LABEL[status]}`}
              >
                {counts[status] ?? 0}
              </Link>
            ) : (
              (counts[status] ?? 0)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
