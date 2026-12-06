import Link from 'next/link'

import type { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { QUEUE_TABS } from '../../../cases/caseFilters'
import { listHref } from '../../../../components/lists/searchFilters'
import { CASE_STATUS_LABEL } from '../../../../components/labels/caseLabels'

/** One status and its case count, linked to the queue tab when there is one. */
export function CaseCountItem({ status, count }: { status: CaseStatus; count: number }) {
  const label = CASE_STATUS_LABEL[status]
  const href = QUEUE_TABS.includes(status) ? listHref('/cases', { status }) : null
  const linkLabel = `${count} ${label}`

  const countValue = href ? (
    <Link href={href} aria-label={linkLabel}>
      {count}
    </Link>
  ) : (
    count
  )

  return (
    <div className="flex flex-col gap-1 text-sm text-muted">
      <dt>{label}</dt>
      <dd className="text-xl font-bold text-fg">{countValue}</dd>
    </div>
  )
}
