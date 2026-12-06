import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../components/states/loading-state'
import { PageHeader } from '../components/page-header'
import { OverviewSection } from './overview/components/overview-section'

export const metadata: Metadata = { title: 'Overview' }

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Overview" />
      <Suspense fallback={<LoadingState label="Loading overview" />}>
        <div className="flex flex-col gap-4">
          <OverviewSection />
        </div>
      </Suspense>
    </>
  )
}
