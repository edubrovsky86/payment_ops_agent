import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { ApiError } from '../../../api-client/api.errors'
import { getCaseDetail, getCaseQueue, getCurrentSession } from '../../../api-client/serverApiClient'
import { LoadingState } from '../../../components/states/LoadingState'
import { StatusBadge } from '../../../components/StatusBadge'
import { Heading } from '../../../components/ui/Heading'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { cn } from '../../../components/ui/classNames'
import { TransactionsSection } from '../../ledger/components/TransactionsSection'
import { caseHref, nextCase, queueHref } from '../caseFilters'
import { caseLede, withAPersonText } from './detail/caseNarrative'
import {
  approvalsSentence,
  customerMessage,
  fixChanges,
  fixTitle,
  postingLines,
  proposedBy,
} from './review/decisionSummary'
import { getReviewAvailability, ReviewAvailabilityType } from './detail/reviewAvailability'
import { ActionPanel } from './review/ActionPanel'
import { AuditTrail } from './detail/AuditTrail'
import { CaseFacts } from './detail/CaseFacts'
import { CustomerReplyForm } from './review/CustomerReplyForm'
import { DecisionPanel } from './review/DecisionPanel'
import { ProposalEditor } from './proposal-form/ProposalEditor'

import type { CaseDetail } from '../../../../contract/api/caseDetailApi'

const NOT_FOUND_STATUS = 404

/** The panel's title when there is no fix to approve, by case status. */
const NO_PROPOSAL_TITLE: Record<CaseStatus, string> = {
  [CaseStatus.New]: 'Waiting to be picked up',
  [CaseStatus.Processing]: 'The agent is working on it',
  [CaseStatus.NeedsReview]: 'No fix to approve',
  [CaseStatus.AwaitingInfo]: "Waiting for the customer's reply",
  [CaseStatus.Escalated]: 'Choose a fix',
  [CaseStatus.Closed]: 'Closed',
}

/** Props of `CasePanel`. `nextHref` is the next case in the queue, offered once there is nothing left to decide here. */
interface CasePanelProps {
  readonly detail: CaseDetail
  readonly viewer: string
  readonly nextHref: string | null
}

/** The case, with an unknown id sent to the 404 page. */
async function readCase(caseId: CaseId): Promise<CaseDetail> {
  return getCaseDetail(caseId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === NOT_FOUND_STATUS) notFound()
    throw error
  })
}

/** The decision panel when there is a proposal to decide, otherwise what is happening and what the reader can do. */
function CasePanel({ detail, viewer, nextHref }: CasePanelProps) {
  const { summary, evidence, proposal, ledgerPreview } = detail
  const availability = getReviewAvailability(detail, viewer)

  if (proposal && availability.type === ReviewAvailabilityType.Reviewable) {
    return (
      <DecisionPanel
        caseId={summary.id}
        proposal={proposal}
        wording={{
          title: fixTitle(proposal.proposal, evidence),
          proposedBy: proposedBy(proposal),
          postings: ledgerPreview ? postingLines(ledgerPreview, evidence) : [],
          changes: fixChanges(proposal.proposal, evidence),
          customerMessage: customerMessage(proposal.proposal),
          approvals: availability.policyAllows
            ? approvalsSentence({
                view: proposal,
                route: summary.route,
                viewer,
                viewerMayApprove: availability.approveBlockedReason === null,
              })
            : null,
        }}
        approveBlockedReason={availability.approveBlockedReason}
        ownProposal={availability.ownProposal}
        edit={{ route: summary.route, actions: detail.reviewerActions, rail: summary.rail }}
      />
    )
  }

  return (
    <ActionPanel title={NO_PROPOSAL_TITLE[summary.status]}>
      <p>{withAPersonText(detail)}</p>
      {summary.status === CaseStatus.Escalated ? (
        <ProposalEditor
          key={proposal?.id ?? 'none'}
          caseId={summary.id}
          route={summary.route}
          actions={detail.reviewerActions}
          current={proposal}
          rail={summary.rail}
        />
      ) : null}
      {summary.status === CaseStatus.AwaitingInfo ? <CustomerReplyForm caseId={summary.id} /> : null}
      {nextHref && summary.status !== CaseStatus.Escalated ? (
        <Link href={nextHref} className="self-start font-bold">
          Go to the next case
        </Link>
      ) : null}
    </ActionPanel>
  )
}

/** The heading, the decision panel and the facts. */
async function CaseBody({ detail: loading, queueStatus }: { detail: Promise<CaseDetail>; queueStatus: CaseStatus }) {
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

/**
 * The case's ledger transactions and audit trail, folded away until the case is closed. The transactions name the
 * case's customer account by its holder.
 */
async function CaseHistory({ detail: loading, caseId }: { detail: Promise<CaseDetail>; caseId: CaseId }) {
  const detail = await loading
  const customer = {
    accountId: detail.evidence.debtorAccount.accountId,
    holderName: detail.evidence.payment.debtor.name,
  }

  return (
    <details open={detail.summary.status === CaseStatus.Closed} className={cn(SURFACE_CLASS, 'flex flex-col gap-4')}>
      <summary className="cursor-pointer text-lg font-bold">History: ledger transactions and audit trail</summary>
      <div className="mt-4 flex flex-col gap-4">
        <Suspense fallback={<LoadingState label="Loading ledger transactions" />}>
          <TransactionsSection title="Ledger transactions of this case" caseId={caseId} customer={customer} />
        </Suspense>
        <AuditTrail entries={detail.auditTrail} />
      </div>
    </details>
  )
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
