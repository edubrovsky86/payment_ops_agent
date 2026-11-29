import Link from 'next/link'
import { notFound } from 'next/navigation'

import { CaseStatus, type CaseId } from '../../../src/types'
import { ApiError } from '../../api-client/ApiError'
import { getServerApiClient } from '../../api-client/serverApiClient'
import { EmptyState } from '../../components/EmptyState'
import { MoneyText } from '../../components/MoneyText'
import { PageHeader } from '../../components/PageHeader'
import { RAIL_LABEL } from '../../components/labels'
import { StatusBadge } from '../../components/StatusBadge'
import { getReviewAvailability } from '../reviewAvailability'
import { ApprovalControls } from './ApprovalControls'
import { AuditTrail } from './AuditTrail'
import styles from './CaseDetailSection.module.css'
import { EvidencePanel } from './EvidencePanel'
import { LedgerPreview } from './LedgerPreview'
import { ProposalPanel } from './ProposalPanel'
import { ReasoningPanel } from './ReasoningPanel'

const NOT_FOUND_STATUS = 404

/** Loads one case and lays out evidence, proposal, ledger preview, audit trail and the review controls. */
export async function CaseDetailSection({ caseId }: { caseId: CaseId }) {
  const client = await getServerApiClient()
  const detail = await client.getCase(caseId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === NOT_FOUND_STATUS) notFound()
    throw error
  })
  const { summary, proposal, ledgerPreview } = detail
  const availability = getReviewAvailability(detail)

  return (
    <>
      <Link href="/cases">Back to cases</Link>
      <PageHeader title={summary.reference}>
        <span>{RAIL_LABEL[summary.rail]}</span>
        <MoneyText money={{ amount: summary.amount, currency: summary.currency }} />
        <StatusBadge status={summary.status} />
      </PageHeader>
      <div className={styles.columns}>
        <EvidencePanel evidence={detail.evidence} />
        <div className={styles.stack}>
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
      <AuditTrail entries={detail.auditTrail} />
      {proposal && availability.type === 'reviewable' ? (
        <ApprovalControls
          caseId={summary.id}
          proposal={proposal}
          approveBlockedReason={availability.approveBlockedReason}
        />
      ) : null}
    </>
  )
}

function noProposalMessage(status: CaseStatus): string {
  return status === CaseStatus.Processing
    ? 'The agent is still working on this case. No proposal yet.'
    : 'No open proposal on this case.'
}
