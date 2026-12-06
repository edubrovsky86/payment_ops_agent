import type { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { getCaseQueue, getCurrentSession } from '../../../../api-client/serverApiClient'
import { StatusBadge } from '../../../../components/StatusBadge'
import { Heading } from '../../../../components/ui/Heading'
import { caseHref, nextCase } from '../../caseFilters'
import { caseLede } from '../detail/case-narrative/caseLede'
import { CaseFacts } from '../detail/case-facts/CaseFacts'
import { CasePanel } from './CasePanel'

import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'

/** The heading, the decision panel and the facts. */
export async function CaseBody({
  detail: loading,
  queueStatus,
}: {
  detail: Promise<CaseDetail>
  queueStatus: CaseStatus
}) {
  // The queue is only for the "next case" link: if it can't be read, the case still shows, without that link.
  const [detail, session, queue] = await Promise.all([
    loading,
    getCurrentSession(),
    getCaseQueue(queueStatus).catch(() => null),
  ])
  const next = queue ? nextCase(queue.cases, detail.summary.id) : undefined
  const { summary } = detail

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Heading level="page" className="font-mono text-2xl font-bold">
            {summary.reference}
          </Heading>
          <StatusBadge status={summary.status} />
        </div>
        <p className="text-lg">{caseLede(summary, detail.evidence, new Date())}</p>
      </header>
      <div className="grid grid-cols-1 items-start gap-6 @case-columns:grid-cols-case">
        <div className="@case-columns:sticky @case-columns:top-4 @case-columns:col-start-2 @case-columns:row-start-1">
          <CasePanel
            detail={detail}
            viewer={session.displayName}
            nextHref={next ? caseHref(next.id, queueStatus) : null}
          />
        </div>
        <div className="@case-columns:col-start-1 @case-columns:row-start-1">
          <CaseFacts detail={detail} />
        </div>
      </div>
    </>
  )
}
