import { getCaseQueue } from '../../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../../api-client/settle-call'
import { ErrorState } from '../../../../components/states/error-state'
import { queueHref, queueRows, queueTabs } from '../../case-filters'
import { CaseQueueList } from './case-queue-list'

import type { CaseId } from '../../../../../contract/ids/entity-ids.types'
import type { CaseStatus } from '../../../../../contract/cases/case-enums.consts'

/** Loads the tab of the queue the case was opened from and shows it beside the case. */
export async function CaseQueueSidebar({ status, currentId }: { status: CaseStatus; currentId: CaseId }) {
  const result = await settleCall(() => getCaseQueue(status))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  const list = result.value
  const filters = { status }

  return (
    <CaseQueueList
      tabs={queueTabs(filters, list.statusCounts)}
      rows={queueRows({ cases: list.cases, status, currentId }, new Date())}
      more={
        list.total > list.cases.length
          ? { label: `All ${list.total} in this list`, href: queueHref(filters, {}) }
          : null
      }
    />
  )
}
