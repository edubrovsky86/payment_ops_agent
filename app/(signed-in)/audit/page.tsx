import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/loading-state'
import { PageHeader } from '../../components/page-header'
import type { SearchParams } from '../../components/lists/search-filters'
import { AuditFilters } from './components/audit-filters'
import { AuditSection } from './components/audit-section'
import { parseAuditFilters } from './audit-filters'

export const metadata: Metadata = { title: 'Audit log' }

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseAuditFilters(await searchParams)

  return (
    <>
      <PageHeader title="Audit log" />
      <AuditFilters current={filters} />
      <Suspense fallback={<LoadingState label="Loading audit log" />}>
        <AuditSection filters={filters} />
      </Suspense>
    </>
  )
}
