import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import type { SearchParams } from '../../components/lists/searchFilters'
import { AuditFilters } from './components/AuditFilters'
import { AuditSection } from './components/AuditSection'
import { parseAuditFilters } from './auditFilters'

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
