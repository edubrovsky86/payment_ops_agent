import Link from 'next/link'

import { Pager } from '../../../components/lists/Pager'
import { lastPage, pageRange } from '../../../components/lists/searchFilters'
import { auditPageHref } from '../auditFilters'
import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { AuditTable } from './audit-table/AuditTable'

import type { AuditQuery } from '../../../../contract/api/auditApi.types'

const NO_ENTRIES = 'No audit entries match these filters.'
const PAST_THE_END = 'This page is past the end of the audit log.'
const LAST_PAGE_LINK = 'Go to the last page'

/** Loads one page of the audit log for the filters and renders it with where it sits, and empty and error states. */
export async function AuditSection({ filters }: { filters: AuditQuery }) {
  const result = await settleCall(async () => (await getServerApiClient()).getAudit(filters))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  const log = result.value

  if (log.total === 0) return <EmptyState message={NO_ENTRIES} />
  const last = lastPage(log)
  const lastPageHref = auditPageHref(filters, last)

  if (log.page > last) {
    return (
      <>
        <EmptyState message={PAST_THE_END} />
        <Link href={lastPageHref} className="self-start">
          {LAST_PAGE_LINK}
        </Link>
      </>
    )
  }
  const range = pageRange(log)
  const previousHref = log.page > 1 ? auditPageHref(filters, log.page - 1) : null
  const nextHref = range.last < log.total ? auditPageHref(filters, log.page + 1) : null

  return (
    <>
      <AuditTable rows={log.rows} />
      <Pager first={range.first} last={range.last} total={log.total} previousHref={previousHref} nextHref={nextHref} />
    </>
  )
}
