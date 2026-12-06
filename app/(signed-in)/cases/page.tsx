import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/loading-state'
import { PageHeader } from '../../components/page-header'
import { CaseFilters } from './components/queue/case-filters'
import { CaseQueueSection } from './components/case-queue-section'
import { parseCaseFilters, type SearchParams } from './case-filters'

export const metadata: Metadata = { title: 'Cases' }

export default async function CasesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseCaseFilters(await searchParams)

  return (
    <>
      <PageHeader title="Cases" />
      <CaseFilters current={filters} />
      <Suspense fallback={<LoadingState label="Loading cases" />}>
        <CaseQueueSection filters={filters} />
      </Suspense>
    </>
  )
}
