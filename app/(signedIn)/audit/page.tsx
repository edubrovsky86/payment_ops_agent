import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import type { SearchParams } from '../../components/lists/searchFilters'
import { AuditFilters } from './components/AuditFilters'
import { AuditSection } from './components/AuditSection'
import { parseAuditFilters } from './auditFilters'

const TITLE = 'Audit log'
const LOADING_LABEL = 'Loading audit log'

export const metadata: Metadata = { title: TITLE }

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseAuditFilters(await searchParams)

  return (
    <>
      <PageHeader title={TITLE} />
      <AuditFilters current={filters} />
      <Suspense fallback={<LoadingState label={LOADING_LABEL} />}>
        <AuditSection filters={filters} />
      </Suspense>
    </>
  )
}
