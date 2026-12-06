import Link from 'next/link'
import { notFound } from 'next/navigation'

import { type CaseId } from '../../../../../contract/ids/entityIds.types'
import type { CaseStatus } from '../../../../../contract/cases/case.enums'
import { ApiError } from '../../../../apiClient/api.errors'
import { getCaseDetail, preloadCaseTransactions } from '../../../../apiClient/serverApiClient'
import { queueHref } from '../../caseFilters'
import { CaseBody } from './CaseBody'
import { CaseHistory } from './CaseHistory'

import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'

const NOT_FOUND_STATUS = 404

const BACK_LINK = 'Back to the queue'

/** The case, with an unknown id sent to the 404 page. */
async function readCase(caseId: CaseId): Promise<CaseDetail> {
  return getCaseDetail(caseId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === NOT_FOUND_STATUS) notFound()
    throw error
  })
}

/**
 * Lays out one case: the heading and what happened, the decision panel, the facts, then the history (the case's
 * ledger transactions and audit trail). The panel comes first in reading order, so on a phone it sits right under
 * the heading; from `@case-columns:` up it moves beside the facts and stays in view while they scroll. The case read
 * (cached per request, shared with the page's metadata) and the transactions load in parallel.
 */
export function CaseDetailSection({ caseId, queueStatus }: { caseId: CaseId; queueStatus: CaseStatus }) {
  const detail = readCase(caseId)

  preloadCaseTransactions(caseId)
  const backHref = queueHref({}, { status: queueStatus })

  return (
    <div className="@container flex flex-col gap-6">
      <Link href={backHref} className="self-start">
        {BACK_LINK}
      </Link>
      <CaseBody detail={detail} queueStatus={queueStatus} />
      <CaseHistory detail={detail} caseId={caseId} />
    </div>
  )
}
