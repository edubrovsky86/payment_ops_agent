import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/loading-state'
import { PageHeader } from '../../components/page-header'
import { EvalsSection } from './components/evals-section'

export const metadata: Metadata = { title: 'Evals' }

export default function EvalsPage() {
  return (
    <>
      <PageHeader title="Evals" />
      <Suspense fallback={<LoadingState label="Loading eval runs" />}>
        <EvalsSection />
      </Suspense>
    </>
  )
}
