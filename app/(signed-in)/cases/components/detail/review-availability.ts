import { ApprovalDecision, ProposalSource, ProposalStatus } from '../../../../../contract/gateway/proposal'
import { type CaseDetail } from '../../../../../contract/api/case-detail-api'
import { PolicyDecisionType } from '../../../../../contract/gateway/policy-decision'

/** Tags of `ReviewAvailability`. */
export const ReviewAvailabilityType = {
  Reviewable: 'reviewable',
  NoOpenProposal: 'noOpenProposal',
} as const

const OWN_PROPOSAL_REASON = 'You proposed this fix, so someone else must approve it.'

/** An open proposal the viewer can decide on. `ownProposal`: the viewer wrote it, so rejecting takes it back. */
export interface Reviewable {
  readonly type: typeof ReviewAvailabilityType.Reviewable
  readonly approveBlockedReason: string | null
  readonly ownProposal: boolean
  /** The gateway dry run allows the fix, so counting approvals means something. */
  readonly policyAllows: boolean
}

/** What a reviewer can do with a case right now. */
export type ReviewAvailability = Reviewable | { readonly type: typeof ReviewAvailabilityType.NoOpenProposal }

/**
 * Whether two display names are the same reviewer, compared as the gateway policy compares a proposal's author with
 * its approver. The gateway matches earlier approvals by exact name, so for those this is stricter than the gateway.
 */
function sameReviewer(a: string, b: string): boolean {
  return a.normalize('NFKC').trim().toLowerCase() === b.normalize('NFKC').trim().toLowerCase()
}

const ALREADY_APPROVED_REASON = 'You approved this already. The next approval must come from someone else.'

const NO_DRY_RUN_REASON = "The policy check hasn't run yet, so this can't be approved."

function approveBlockedReason(detail: CaseDetail, viewer: string, ownProposal: boolean): string | null {
  const policy = detail.ledgerPreview?.policy

  if (ownProposal) return OWN_PROPOSAL_REASON
  if (
    detail.proposal?.approvals.some(
      (approval) => approval.decision === ApprovalDecision.Approve && sameReviewer(approval.reviewer, viewer),
    )
  )
    return ALREADY_APPROVED_REASON
  if (!policy) return NO_DRY_RUN_REASON
  if (policy.type === PolicyDecisionType.PolicyBlocked) return `The policy blocks this fix: ${policy.reason}.`

  return null
}

/**
 * Works out which review actions a case offers the viewer. Reject is always possible on an open proposal (for its
 * author it withdraws it). Approve is possible only when the gateway dry run allows it and the viewer neither wrote
 * the proposal nor approved it already. The gateway checks both again when the decision arrives; this only says so
 * before the click.
 * @param detail - the case
 * @param viewer - the signed-in reviewer's display name
 * @returns what the controls show
 */
export function getReviewAvailability(detail: CaseDetail, viewer: string): ReviewAvailability {
  const { proposal } = detail

  if (proposal?.status !== ProposalStatus.Open) return { type: ReviewAvailabilityType.NoOpenProposal }
  const ownProposal = proposal.source === ProposalSource.Human && sameReviewer(proposal.author, viewer)

  return {
    type: ReviewAvailabilityType.Reviewable,
    approveBlockedReason: approveBlockedReason(detail, viewer, ownProposal),
    ownProposal,
    policyAllows: detail.ledgerPreview?.policy.type === PolicyDecisionType.PolicyAllowed,
  }
}
