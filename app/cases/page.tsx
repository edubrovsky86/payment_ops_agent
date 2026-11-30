import { Suspense } from 'react'

import { AppShell } from '../components/AppShell'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { CaseFilters } from './components/CaseFilters'
import { CaseQueueSection } from './components/CaseQueueSection'
import { parseCaseFilters, type SearchParams } from './caseFilters'

export default async function CasesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseCaseFilters(await searchParams)

  return (
    <AppShell>
      <PageHeader title="Cases" />
      <CaseFilters current={filters} />
      <Suspense fallback={<LoadingState label="Loading cases" />}>
        <CaseQueueSection filters={filters} />
      </Suspense>
    </AppShell>
  )
}
