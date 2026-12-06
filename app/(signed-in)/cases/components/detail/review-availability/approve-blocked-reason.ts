import { ApprovalDecision } from '../../../../../../contract/gateway/proposal.types'
import { PolicyDecisionType } from '../../../../../../contract/gateway/policy-decision.types'
import { sameReviewer } from './same-reviewer'

import type { CaseDetail } from '../../../../../../contract/api/case-detail-api.types'

const OWN_PROPOSAL_REASON = 'You proposed this fix, so someone else must approve it.'

const ALREADY_APPROVED_REASON = 'You approved this already. The next approval must come from someone else.'

const NO_DRY_RUN_REASON = "The policy check hasn't run yet, so this can't be approved."

/**
 * Why the viewer cannot approve this proposal yet, or `null` when they can: they wrote it, already approved it, or
 * the gateway dry run has not run or blocks the fix.
 */
export function approveBlockedReason(detail: CaseDetail, viewer: string, ownProposal: boolean): string | null {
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
