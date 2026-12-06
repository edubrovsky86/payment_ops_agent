import type { CaseId } from '../../../../../contract/ids/entity-ids.types'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { ApiError } from '../../../../api-client/api.errors'
import { getCaseDetail } from '../../../../api-client/server-api-client'
import { queueHref } from '../../case-filters'
import { CaseBody } from './case-body'
import { CaseHistory } from './case-history'

import type { CaseDetail } from '../../../../../contract/api/case-detail-api.types'

const NOT_FOUND_STATUS = 404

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

  return (
    <div className="@container flex flex-col gap-6">
      <Link href={queueHref({}, { status: queueStatus })} className="self-start">
        Back to the queue
      </Link>
      <CaseBody detail={detail} queueStatus={queueStatus} />
      <CaseHistory detail={detail} caseId={caseId} />
    </div>
  )
}
