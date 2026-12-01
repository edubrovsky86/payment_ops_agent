import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { Stack } from '../components/ui/Stack'
import { OverviewSection } from './overview/components/OverviewSection'

export const metadata: Metadata = { title: 'Overview' }

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Overview" />
      <Suspense fallback={<LoadingState label="Loading overview" />}>
        <Stack>
          <OverviewSection />
        </Stack>
      </Suspense>
    </>
  )
}
