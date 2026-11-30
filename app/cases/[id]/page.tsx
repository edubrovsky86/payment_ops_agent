import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { caseIdSchema } from '../../../src/types/entityIds'
import { AppShell } from '../../components/AppShell'
import { LoadingState } from '../../components/LoadingState'
import { CaseDetailSection } from '../components/CaseDetailSection'

export default async function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const caseId = caseIdSchema.safeParse((await params).id)

  if (!caseId.success) notFound()

  return (
    <AppShell>
      <Suspense fallback={<LoadingState label="Loading case" />}>
        <CaseDetailSection caseId={caseId.data} />
      </Suspense>
    </AppShell>
  )
}
