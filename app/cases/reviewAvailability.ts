import { ApprovalDecision } from '../../contract/gateway/approvalDecision'
import { ProposalStatus } from '../../contract/gateway/proposalStatus'
import { type CaseDetail, type ProposalView } from '../../contract/api'
import { PolicyDecisionType } from '../../contract/gateway/policyDecision'

/** Tags of `ReviewAvailability`. */
export const ReviewAvailabilityType = {
  Reviewable: 'reviewable',
  NoOpenProposal: 'noOpenProposal',
} as const

/** What a reviewer can do with a case right now. */
export type ReviewAvailability =
  | { readonly type: typeof ReviewAvailabilityType.Reviewable; readonly approveBlockedReason: string | null }
  | { readonly type: typeof ReviewAvailabilityType.NoOpenProposal }

const NO_DRY_RUN_REASON = 'The gateway dry run has not run yet'

/**
 * Works out which review actions a case offers. Reject is always possible on an open proposal. Approve is
 * possible only when the gateway dry run allows it.
 * @param detail - the case
 * @returns what the controls show
 */
export function getReviewAvailability(detail: CaseDetail): ReviewAvailability {
  if (detail.proposal?.status !== ProposalStatus.Open) return { type: ReviewAvailabilityType.NoOpenProposal }
  const policy = detail.ledgerPreview?.policy

  if (!policy) return { type: ReviewAvailabilityType.Reviewable, approveBlockedReason: NO_DRY_RUN_REASON }
  if (policy.type === PolicyDecisionType.PolicyBlocked)
    return { type: ReviewAvailabilityType.Reviewable, approveBlockedReason: policy.reason }

  return { type: ReviewAvailabilityType.Reviewable, approveBlockedReason: null }
}

/**
 * Counts the approvals a proposal has so far.
 * @param proposal - the stored proposal
 * @returns number of `approve` decisions
 */
export function countApprovals(proposal: ProposalView): number {
  return proposal.approvals.filter((approval) => approval.decision === ApprovalDecision.Approve).length
}
