import Link from 'next/link'

import { Pager } from '../../../components/lists/pager'
import { lastPage, pageRange } from '../../../components/lists/search-filters'
import { auditPageHref } from '../audit-filters'
import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { EmptyState } from '../../../components/states/empty-state'
import { ErrorState } from '../../../components/states/error-state'
import { AuditTable } from './audit-table'

import type { AuditQuery } from '../../../../contract/api/audit-api.types'

/** Loads one page of the audit log for the filters and renders it with where it sits, and empty and error states. */
export async function AuditSection({ filters }: { filters: AuditQuery }) {
  const result = await settleCall(async () => (await getServerApiClient()).getAudit(filters))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  const log = result.value

  if (log.total === 0) return <EmptyState message="No audit entries match these filters." />
  const last = lastPage(log)

  if (log.page > last) {
    return (
      <>
        <EmptyState message="This page is past the end of the audit log." />
        <Link href={auditPageHref(filters, last)} className="self-start">
          Go to the last page
        </Link>
      </>
    )
  }
  const range = pageRange(log)

  return (
    <>
      <AuditTable rows={log.rows} />
      <Pager
        first={range.first}
        last={range.last}
        total={log.total}
        previousHref={log.page > 1 ? auditPageHref(filters, log.page - 1) : null}
        nextHref={range.last < log.total ? auditPageHref(filters, log.page + 1) : null}
      />
    </>
  )
}
