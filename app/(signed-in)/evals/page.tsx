import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { EvalsSection } from './components/EvalsSection'

const TITLE = 'Evals'
const LOADING_LABEL = 'Loading eval runs'

export const metadata: Metadata = { title: TITLE }

export default function EvalsPage() {
  return (
    <>
      <PageHeader title={TITLE} />
      <Suspense fallback={<LoadingState label={LOADING_LABEL} />}>
        <EvalsSection />
      </Suspense>
    </>
  )
}
