import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'

import { caseIdSchema } from '../../../../contract/ids/entityIds'
import { getServerApiClient } from '../../../api-client/serverApiClient'
import { LoadingState } from '../../../components/LoadingState'
import { CaseDetailSection } from '../components/CaseDetailSection'

/** Props of the case page. */
interface CaseDetailPageProps {
  readonly params: Promise<{ id: string }>
}

/** The case's payment reference for the page title, or `null` when the id is invalid or the case can't be read. */
const getCaseReference = cache(async (id: string): Promise<string | null> => {
  const caseId = caseIdSchema.safeParse(id)

  if (!caseId.success) return null

  const client = await getServerApiClient()

  return client.getCase(caseId.data).then(
    (detail) => detail.summary.reference,
    () => null,
  )
})

export async function generateMetadata({ params }: CaseDetailPageProps): Promise<Metadata> {
  return { title: (await getCaseReference((await params).id)) ?? 'Case' }
}

export default async function CaseDetailPage({ params }: CaseDetailPageProps) {
  const caseId = caseIdSchema.safeParse((await params).id)

  if (!caseId.success) notFound()

  return (
    <Suspense fallback={<LoadingState label="Loading case" />}>
      <CaseDetailSection caseId={caseId.data} />
    </Suspense>
  )
}
