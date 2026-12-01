import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { caseIdSchema } from '../../../../contract/ids/entityIds'
import { ApiError } from '../../../api-client/ApiError'
import { getCaseDetail } from '../../../api-client/serverApiClient'
import { LoadingState } from '../../../components/LoadingState'
import { CaseDetailSection } from '../components/CaseDetailSection'

/** Props of the case page. */
interface CaseDetailPageProps {
  readonly params: Promise<{ id: string }>
}

/** The title fallback when the case can't be read for another reason (the page then shows why). */
const UNKNOWN_CASE_TITLE = 'Case'

const NOT_FOUND_STATUS = 404

export async function generateMetadata({ params }: CaseDetailPageProps): Promise<Metadata> {
  const caseId = caseIdSchema.safeParse((await params).id)

  if (!caseId.success) notFound()

  const reference = await getCaseDetail(caseId.data).then(
    (detail) => detail.summary.reference,
    (error: unknown) => {
      if (error instanceof ApiError && error.status === NOT_FOUND_STATUS) notFound()

      return UNKNOWN_CASE_TITLE
    },
  )

  return { title: reference }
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
