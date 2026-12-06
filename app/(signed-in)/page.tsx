import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../components/states/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { OverviewSection } from './overview/components/OverviewSection'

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
