import { ProposalSource, ProposalStatus } from '../../../../../../contract/gateway/proposal.types'
import { PolicyDecisionType } from '../../../../../../contract/gateway/policy-decision.types'
import { sameReviewer } from './same-reviewer'
import { approveBlockedReason } from './approve-blocked-reason'

import type { CaseDetail } from '../../../../../../contract/api/case-detail-api.types'

/** Tags of `ReviewAvailability`. */
export const ReviewAvailabilityType = {
  Reviewable: 'reviewable',
  NoOpenProposal: 'noOpenProposal',
} as const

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
