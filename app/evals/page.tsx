import { Suspense } from 'react'

import { AppShell } from '../components/AppShell'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { EvalsSection } from './components/EvalsSection'

export default function EvalsPage() {
  return (
    <AppShell>
      <PageHeader title="Evals" />
      <Suspense fallback={<LoadingState label="Loading eval runs" />}>
        <EvalsSection />
      </Suspense>
    </AppShell>
  )
}
