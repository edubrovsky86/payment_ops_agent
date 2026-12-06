import Link from 'next/link'

import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { Pager } from '../../../components/lists/Pager'
import { lastPage, pageRange } from '../../../components/lists/searchFilters'
import { queueHref, queueTabs } from '../caseFilters'
import { CaseTable } from './queue/case-table/CaseTable'
import { QueueTabs } from './queue/queue-tabs/QueueTabs'

import type { CaseListQuery } from '../../../../contract/api/caseListApi.types'
import type { CaseStatus } from '../../../../contract/cases/caseEnums.consts'

const PAST_THE_END = 'This page is past the end of the list.'
const LAST_PAGE_LINK = 'Go to the last page'
const NO_CASES = 'No cases in this list.'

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
  const lastPageHref = queueHref(filters, { page: last })
  const tabs = queueTabs(filters, list.statusCounts)
  const previousHref = list.page > 1 ? queueHref(filters, { page: list.page - 1 }) : null
  const nextHref = range.last < list.total ? queueHref(filters, { page: list.page + 1 }) : null
  const now = new Date()
  const hiddenSentence = `${list.hiddenComplianceCount} cases with compliance are not shown for your role.`

  if (list.page > last) {
    return (
      <>
        <EmptyState message={PAST_THE_END} />
        <Link href={lastPageHref} className="self-start">
          {LAST_PAGE_LINK}
        </Link>
      </>
    )
  }

  const cases =
    list.cases.length === 0 ? (
      <EmptyState message={NO_CASES} />
    ) : (
      <CaseTable cases={list.cases} status={filters.status} now={now} />
    )

  const pager =
    list.total > 0 ? (
      <Pager first={range.first} last={range.last} total={list.total} previousHref={previousHref} nextHref={nextHref} />
    ) : null

  const hiddenNote = list.hiddenComplianceCount > 0 ? <p className="text-sm text-muted">{hiddenSentence}</p> : null

  return (
    <>
      <QueueTabs tabs={tabs} />
      {cases}
      {pager}
      {hiddenNote}
    </>
  )
}
