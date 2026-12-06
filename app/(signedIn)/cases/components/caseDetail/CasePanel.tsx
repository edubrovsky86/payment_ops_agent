import { getReviewAvailability, ReviewAvailabilityType } from '../detail/reviewAvailability/getReviewAvailability'
import { approvalsSentence } from '../review/decisionSummary/approvalsSentence'
import { customerMessage, fixTitle } from '../review/decisionSummary/decisionSummary'
import { fixChanges } from '../review/decisionSummary/fixChanges'
import { postingLines } from '../review/decisionSummary/postingLines'
import { proposedBy } from '../review/decisionSummary/proposedBy'
import { DecisionPanel } from '../review/decisionPanel/DecisionPanel'
import { NoProposalPanel } from './NoProposalPanel'

import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'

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

  if (!proposal || availability.type !== ReviewAvailabilityType.Reviewable) {
    return <NoProposalPanel detail={detail} nextHref={nextHref} />
  }

  const approvals = availability.policyAllows
    ? approvalsSentence({
        view: proposal,
        route: summary.route,
        viewer,
        viewerMayApprove: availability.approveBlockedReason === null,
      })
    : null
  const wording = {
    title: fixTitle(proposal.proposal, evidence),
    proposedBy: proposedBy(proposal),
    postings: ledgerPreview ? postingLines(ledgerPreview, evidence) : [],
    changes: fixChanges(proposal.proposal, evidence),
    customerMessage: customerMessage(proposal.proposal),
    approvals,
  }
  const edit = { route: summary.route, actions: detail.reviewerActions, rail: summary.rail }

  return (
    <DecisionPanel
      caseId={summary.id}
      proposal={proposal}
      wording={wording}
      approveBlockedReason={availability.approveBlockedReason}
      ownProposal={availability.ownProposal}
      edit={edit}
    />
  )
}
