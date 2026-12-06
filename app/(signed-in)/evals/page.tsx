import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { EvalsSection } from './components/EvalsSection'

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
