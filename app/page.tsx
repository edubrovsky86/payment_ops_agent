import { Suspense } from 'react'

import { AppShell } from './components/AppShell'
import { LoadingState } from './components/LoadingState'
import { PageHeader } from './components/PageHeader'
import { Stack } from './components/primitives/Stack'
import { OverviewSection } from './overview/components/OverviewSection'

export default function OverviewPage() {
  return (
    <AppShell>
      <PageHeader title="Overview" />
      <Suspense fallback={<LoadingState label="Loading overview" />}>
        <Stack>
          <OverviewSection />
        </Stack>
      </Suspense>
    </AppShell>
  )
}
