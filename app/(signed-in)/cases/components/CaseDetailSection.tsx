import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { ApiError } from '../../../api-client/ApiError'
import { getServerApiClient } from '../../../api-client/serverApiClient'
import { EmptyState } from '../../../components/EmptyState'
import { LoadingState } from '../../../components/LoadingState'
import { MoneyText } from '../../../components/MoneyText'
import { PageHeader } from '../../../components/PageHeader'
import { RAIL_LABEL } from '../../../components/ledgerLabels'
import { Box } from '../../../components/ui/Box'
import { Stack } from '../../../components/ui/Stack'
import { Text } from '../../../components/ui/Text'
import { StatusBadge } from '../../../components/StatusBadge'
import { TransactionsSection } from '../../ledger/components/TransactionsSection'
import { getReviewAvailability, ReviewAvailabilityType } from '../reviewAvailability'
import { ApprovalControls } from './ApprovalControls'
import { AuditTrail } from './AuditTrail'
import { CustomerReplyForm } from './CustomerReplyForm'
import styles from './CaseDetailSection.module.css'
import { EvidencePanel } from './EvidencePanel'
import { LedgerPreview } from './LedgerPreview'
import { ProposalEditor } from './ProposalEditor'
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
    <Stack>
      <Link href="/cases">Back to cases</Link>
      <PageHeader title={summary.reference}>
        <Text inline>{RAIL_LABEL[summary.rail]}</Text>
        <MoneyText money={{ amount: summary.amount, currency: summary.currency }} />
        <StatusBadge status={summary.status} />
      </PageHeader>
      <Box className={styles.columns}>
        <EvidencePanel evidence={detail.evidence} />
        <Stack>
          {proposal ? (
            <>
              <ProposalPanel view={proposal} />
              <ReasoningPanel proposal={proposal.proposal} />
            </>
          ) : (
            <EmptyState message={noProposalMessage(summary.status)} />
          )}
        </Stack>
      </Box>
      {ledgerPreview ? <LedgerPreview preview={ledgerPreview} /> : null}
      <Suspense fallback={<LoadingState label="Loading ledger transactions" />}>
        <TransactionsSection title="Ledger transactions of this case" caseId={summary.id} />
      </Suspense>
      <AuditTrail entries={detail.auditTrail} />
      {proposal && availability.type === ReviewAvailabilityType.Reviewable ? (
        <ApprovalControls
          caseId={summary.id}
          proposal={proposal}
          approveBlockedReason={availability.approveBlockedReason}
        />
      ) : null}
      {availability.type === ReviewAvailabilityType.Reviewable || summary.status === CaseStatus.Escalated ? (
        <ProposalEditor key={proposal?.id ?? 'none'} caseId={summary.id} route={summary.route} current={proposal} />
      ) : null}
      {summary.status === CaseStatus.AwaitingInfo ? <CustomerReplyForm caseId={summary.id} /> : null}
    </Stack>
  )
}

function noProposalMessage(status: CaseStatus): string {
  return status === CaseStatus.Processing
    ? 'The agent is still working on this case. No proposal yet.'
    : 'No open proposal on this case.'
}
