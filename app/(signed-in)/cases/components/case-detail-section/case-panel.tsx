import Link from 'next/link'
import { CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { withAPersonText } from '../detail/case-narrative/with-a-person-text'
import { approvalsSentence } from '../review/decision-summary/approvals-sentence'
import { customerMessage, fixTitle } from '../review/decision-summary/decision-summary'
import { fixChanges } from '../review/decision-summary/fix-changes'
import { postingLines } from '../review/decision-summary/posting-lines'
import { proposedBy } from '../review/decision-summary/proposed-by'
import { getReviewAvailability, ReviewAvailabilityType } from '../detail/review-availability/get-review-availability'
import { ActionPanel } from '../review/action-panel'
import { CustomerReplyForm } from '../review/customer-reply-form'
import { DecisionPanel } from '../review/decision-panel/decision-panel'
import { ProposalEditor } from '../proposal-form/proposal-editor/proposal-editor'

import type { CaseDetail } from '../../../../../contract/api/case-detail-api.types'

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

/** The decision panel when there is a proposal to decide, otherwise what is happening and what the reader can do. */
export function CasePanel({ detail, viewer, nextHref }: CasePanelProps) {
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
