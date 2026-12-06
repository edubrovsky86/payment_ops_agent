import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { CaseFilters } from './components/queue/CaseFilters'
import { CaseQueueSection } from './components/CaseQueueSection'
import { parseCaseFilters, type SearchParams } from './caseFilters'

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
