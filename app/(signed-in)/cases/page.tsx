import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { CaseFilters } from './components/queue/CaseFilters'
import { CaseQueueSection } from './components/CaseQueueSection'
import { parseCaseFilters, type SearchParams } from './caseFilters'

const TITLE = 'Cases'
const LOADING_LABEL = 'Loading cases'

export const metadata: Metadata = { title: TITLE }

export default async function CasesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseCaseFilters(await searchParams)

  return (
    <>
      <PageHeader title={TITLE} />
      <CaseFilters current={filters} />
      <Suspense fallback={<LoadingState label={LOADING_LABEL} />}>
        <CaseQueueSection filters={filters} />
      </Suspense>
    </>
  )
}
