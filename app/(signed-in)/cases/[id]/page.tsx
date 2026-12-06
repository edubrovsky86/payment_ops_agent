import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { caseIdSchema } from '../../../../contract/ids/entityIds.types'
import { ApiError } from '../../../api-client/api.errors'
import { getCaseDetail } from '../../../api-client/serverApiClient'
import { LoadingState } from '../../../components/states/LoadingState'
import { CaseDetailSection } from '../components/case-detail/CaseDetailSection'
import { CaseQueueSidebar } from '../components/queue/CaseQueueSidebar'
import { parseCaseFilters, type SearchParams } from '../caseFilters'

/** Props of the case page. */
interface CaseDetailPageProps {
  readonly params: Promise<{ id: string }>
  /** `status`: the queue tab the case was opened from, shown beside it. */
  readonly searchParams: Promise<SearchParams>
}

/** The title fallback when the case can't be read for another reason (the page then shows why). */
const UNKNOWN_CASE_TITLE = 'Case'

const NOT_FOUND_STATUS = 404

/** What each section's loading state says. */
const LOADING_LABEL = { queue: 'Loading the queue', case: 'Loading case' } as const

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

/**
 * One case, and from `xl:` up the queue tab it was opened from beside it, so the reviewer moves from case to case
 * without going back. On narrower screens the queue is its own page.
 */
export default async function CaseDetailPage({ params, searchParams }: CaseDetailPageProps) {
  const caseId = caseIdSchema.safeParse((await params).id)

  if (!caseId.success) notFound()
  const { status } = parseCaseFilters(await searchParams)

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-desk">
      <div className="hidden xl:sticky xl:top-4 xl:block xl:max-h-screen xl:overflow-y-auto">
        <Suspense fallback={<LoadingState label={LOADING_LABEL.queue} />}>
          <CaseQueueSidebar status={status} currentId={caseId.data} />
        </Suspense>
      </div>
      <Suspense fallback={<LoadingState label={LOADING_LABEL.case} />}>
        <CaseDetailSection caseId={caseId.data} queueStatus={status} />
      </Suspense>
    </div>
  )
}
