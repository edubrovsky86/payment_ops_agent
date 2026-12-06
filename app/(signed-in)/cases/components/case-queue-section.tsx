import Link from 'next/link'

import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { EmptyState } from '../../../components/states/empty-state'
import { ErrorState } from '../../../components/states/error-state'
import { Pager } from '../../../components/lists/pager'
import { lastPage, pageRange } from '../../../components/lists/search-filters'
import { queueHref, queueTabs } from '../case-filters'
import { CaseTable } from './queue/case-table'
import { QueueTabs } from './queue/queue-tabs'

import type { CaseListQuery } from '../../../../contract/api/case-list-api.types'
import type { CaseStatus } from '../../../../contract/cases/case-enums.consts'

/**
 * Loads one page of the case queue and renders it: the tabs with their counts, the cases, and where the page sits,
 * with an empty state and a note about hidden compliance cases.
 */
export async function CaseQueueSection({ filters }: { filters: CaseListQuery & { readonly status: CaseStatus } }) {
  const result = await settleCall(async () => (await getServerApiClient()).listCases(filters))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  const list = result.value
  const range = pageRange(list)
  const last = lastPage(list)

  if (list.page > last) {
    return (
      <>
        <EmptyState message="This page is past the end of the list." />
        <Link href={queueHref(filters, { page: last })} className="self-start">
          Go to the last page
        </Link>
      </>
    )
  }

  return (
    <>
      <QueueTabs tabs={queueTabs(filters, list.statusCounts)} />
      {list.cases.length === 0 ? (
        <EmptyState message="No cases in this list." />
      ) : (
        <CaseTable cases={list.cases} status={filters.status} now={new Date()} />
      )}
      {list.total > 0 ? (
        <Pager
          first={range.first}
          last={range.last}
          total={list.total}
          previousHref={list.page > 1 ? queueHref(filters, { page: list.page - 1 }) : null}
          nextHref={range.last < list.total ? queueHref(filters, { page: list.page + 1 }) : null}
        />
      ) : null}
      {list.hiddenComplianceCount > 0 ? (
        <p className="text-sm text-muted">
          {list.hiddenComplianceCount} cases with compliance are not shown for your role.
        </p>
      ) : null}
    </>
  )
}
