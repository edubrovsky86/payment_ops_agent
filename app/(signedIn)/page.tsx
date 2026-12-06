import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../components/states/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { OverviewSection } from './overview/components/OverviewSection'

const TITLE = 'Overview'
const LOADING_LABEL = 'Loading overview'

export const metadata: Metadata = { title: TITLE }

export default function OverviewPage() {
  return (
    <>
      <PageHeader title={TITLE} />
      <Suspense fallback={<LoadingState label={LOADING_LABEL} />}>
        <div className="flex flex-col gap-4">
          <OverviewSection />
        </div>
      </Suspense>
    </>
  )
}
