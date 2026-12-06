import { getCaseQueue } from '../../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../../api-client/settleCall'
import { ErrorState } from '../../../../components/states/ErrorState'
import { queueHref, queueRows, queueTabs } from '../../caseFilters'
import { CaseQueueList } from './case-queue-list/CaseQueueList'

import type { CaseId } from '../../../../../contract/ids/entityIds.types'
import type { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'

/** Loads the tab of the queue the case was opened from and shows it beside the case. */
export async function CaseQueueSidebar({ status, currentId }: { status: CaseStatus; currentId: CaseId }) {
  const result = await settleCall(() => getCaseQueue(status))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  const list = result.value
  const filters = { status }
  const tabs = queueTabs(filters, list.statusCounts)
  const rows = queueRows({ cases: list.cases, status, currentId }, new Date())
  const more =
    list.total > list.cases.length ? { label: `All ${list.total} in this list`, href: queueHref(filters, {}) } : null

  return <CaseQueueList tabs={tabs} rows={rows} more={more} />
}
