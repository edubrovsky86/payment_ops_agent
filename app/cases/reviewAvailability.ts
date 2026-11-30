import { ApprovalDecision } from '../../contract/gateway/approvalDecision'
import { ProposalStatus } from '../../contract/gateway/proposalStatus'
import { type CaseDetail, type ProposalView } from '../../contract/api'

/** What a reviewer can do with a case right now. */
export type ReviewAvailability =
  { readonly type: 'reviewable'; readonly approveBlockedReason: string | null } | { readonly type: 'noOpenProposal' }

/** The `type` the API gives a dry run that the gateway policy blocks (`ledgerPreviewSchema`). */
const POLICY_BLOCKED = 'policyBlocked'
const NO_DRY_RUN_REASON = 'The gateway dry run has not run yet'

/**
 * Works out which review actions a case offers. Reject is always possible on an open proposal. Approve is
 * possible only when the gateway dry run allows it.
 * @param detail - the case
 * @returns what the controls show
 */
export function getReviewAvailability(detail: CaseDetail): ReviewAvailability {
  if (detail.proposal?.status !== ProposalStatus.Open) return { type: 'noOpenProposal' }
  const policy = detail.ledgerPreview?.policy

  if (!policy) return { type: 'reviewable', approveBlockedReason: NO_DRY_RUN_REASON }
  if (policy.type === POLICY_BLOCKED) return { type: 'reviewable', approveBlockedReason: policy.reason }

  return { type: 'reviewable', approveBlockedReason: null }
}

/**
 * Counts the approvals a proposal has so far.
 * @param proposal - the stored proposal
 * @returns number of `approve` decisions
 */
export function countApprovals(proposal: ProposalView): number {
  return proposal.approvals.filter((approval) => approval.decision === ApprovalDecision.Approve).length
}
