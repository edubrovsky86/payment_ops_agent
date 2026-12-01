import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { ApiError } from '../../../api-client/ApiError'
import { getCaseDetail, getCurrentSession } from '../../../api-client/serverApiClient'
import { EmptyState } from '../../../components/EmptyState'
import { LoadingState } from '../../../components/LoadingState'
import { MoneyText } from '../../../components/MoneyText'
import { PageHeader } from '../../../components/PageHeader'
import { RAIL_LABEL } from '../../../components/ledgerLabels'
import { StatusBadge } from '../../../components/StatusBadge'
import { TransactionsSection } from '../../ledger/components/TransactionsSection'
import { getReviewAvailability, ReviewAvailabilityType } from '../reviewAvailability'
import { ApprovalControls } from './ApprovalControls'
import { AuditTrail } from './AuditTrail'
import { CustomerReplyForm } from './CustomerReplyForm'
import { EvidencePanel } from './EvidencePanel'
import { LedgerPreview } from './LedgerPreview'
import { ProposalEditor } from './ProposalEditor'
import { ProposalPanel } from './ProposalPanel'
import { ReasoningPanel } from './ReasoningPanel'

import type { CaseDetail } from '../../../../contract/api'

const NOT_FOUND_STATUS = 404

/**
 * Lays out one case: evidence, proposal, ledger preview, the case's ledger transactions, audit trail and the review
 * controls. The case read (cached per request, shared with the page's metadata) starts here, and the transactions
 * section loads beside the parts that wait for the case, so the two calls run in parallel.
 */
export function CaseDetailSection({ caseId }: { caseId: CaseId }) {
  const detail = readCase(caseId)

  return (
    <div className="@container flex flex-col gap-4">
      <CaseOverview detail={detail} />
      <Suspense fallback={<LoadingState label="Loading ledger transactions" />}>
        <TransactionsSection title="Ledger transactions of this case" caseId={caseId} />
      </Suspense>
      <CaseReview detail={detail} />
    </div>
  )
}

/** The case and its proposal: the parts above the ledger transactions. */
async function CaseOverview({ detail }: { detail: Promise<CaseDetail> }) {
  const { summary, evidence, proposal, ledgerPreview } = await detail

  return (
    <>
      <Link href="/cases" className="self-start">
        Back to cases
      </Link>
      <PageHeader title={summary.reference}>
        <span>{RAIL_LABEL[summary.rail]}</span>
        <MoneyText money={{ amount: summary.amount, currency: summary.currency }} />
        <StatusBadge status={summary.status} />
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 @case-columns:grid-cols-2">
        <EvidencePanel evidence={evidence} />
        <div className="flex flex-col gap-4">
          {proposal ? (
            <>
              <ProposalPanel view={proposal} />
              <ReasoningPanel proposal={proposal.proposal} />
            </>
          ) : (
            <EmptyState message={noProposalMessage(summary.status)} />
          )}
        </div>
      </div>
      {ledgerPreview ? <LedgerPreview preview={ledgerPreview} /> : null}
    </>
  )
}

/** The audit trail and what the reviewer can do: the parts below the ledger transactions. */
async function CaseReview({ detail: loading }: { detail: Promise<CaseDetail> }) {
  const [detail, session] = await Promise.all([loading, getCurrentSession()])
  const { summary, proposal } = detail
  const availability = getReviewAvailability(detail, session.displayName)

  return (
    <>
      <AuditTrail entries={detail.auditTrail} />
      {/* No key on ApprovalControls: ProposalEditor below already uses the proposal id as its key, and siblings must
          not share one (React then keeps a stale copy). The controls drop a decision about another proposal themselves. */}
      {proposal && availability.type === ReviewAvailabilityType.Reviewable ? (
        <ApprovalControls
          caseId={summary.id}
          proposal={proposal}
          approveBlockedReason={availability.approveBlockedReason}
          ownProposal={availability.ownProposal}
        />
      ) : null}
      {availability.type === ReviewAvailabilityType.Reviewable || summary.status === CaseStatus.Escalated ? (
        <ProposalEditor
          key={proposal?.id ?? 'none'}
          caseId={summary.id}
          route={summary.route}
          actions={detail.reviewerActions}
          current={proposal}
        />
      ) : null}
      {summary.status === CaseStatus.AwaitingInfo ? <CustomerReplyForm caseId={summary.id} /> : null}
    </>
  )
}

/** The case, with an unknown id sent to the 404 page. */
async function readCase(caseId: CaseId): Promise<CaseDetail> {
  return getCaseDetail(caseId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === NOT_FOUND_STATUS) notFound()
    throw error
  })
}

function noProposalMessage(status: CaseStatus): string {
  return status === CaseStatus.Processing
    ? 'The agent is still working on this case. No proposal yet.'
    : 'No open proposal on this case.'
}
