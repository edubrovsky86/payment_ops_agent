import { Suspense } from 'react'

import { AppShell } from '../components/AppShell'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import type { SearchParams } from '../components/searchFilters'
import { AuditFilters } from './components/AuditFilters'
import { AuditSection } from './components/AuditSection'
import { parseAuditFilters } from './auditFilters'

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseAuditFilters(await searchParams)

  return (
    <AppShell>
      <PageHeader title="Audit log" />
      <AuditFilters current={filters} />
      <Suspense fallback={<LoadingState label="Loading audit log" />}>
        <AuditSection filters={filters} />
      </Suspense>
    </AppShell>
  )
}
