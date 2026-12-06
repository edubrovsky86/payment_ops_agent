import { FixAction } from '../../../../contract/cases/case.enums'
import { reviewerActionsOf } from '../../../../contract/gateway/routeActions'
import { isSanctionsHold } from './sanctionsHold'
import { allowedActions, checkRoute } from './checkRoute'
import { checkProposer } from './checkProposer'
import { checkResendImmutable } from './checkResendImmutable'
import { checkResendScreening } from './checkResendScreening'
import { checkAmountLimit } from './checkAmountLimit'
import { allow } from './allow'

import type { ReviewerAction } from '../../../../contract/gateway/routeActions'
import type { PolicyDecision } from '../../../../contract/gateway/policyDecision.types'
import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'
import type { PolicyActor } from '../../shared/policyActor'

/** A proposal to check, with its evidence and its author. Parameters must already hold real values, not tokens. */
export interface PolicyRequest {
  readonly proposal: Proposal
  readonly evidence: EvidenceBundle
  readonly proposer: PolicyActor
}

/**
 * Decides whether a proposal is allowed and how many approvals it needs. Pure: the same request always gives
 * the same decision. Checks run in this order: route, actor, resend immutability, sanctions screening of the
 * resend's beneficiary, amount limit, approval count.
 */
export function evaluateProposal(request: PolicyRequest): PolicyDecision {
  const { proposal, evidence, proposer } = request

  return (
    checkRoute(proposal.action, evidence) ??
    checkProposer(proposal.action, evidence.route, proposer) ??
    checkResendImmutable(proposal) ??
    checkResendScreening(proposal, evidence) ??
    checkAmountLimit(proposal.action, evidence) ??
    allow(proposal, evidence)
  )
}

/**
 * The fixes a reviewer may propose on a case: the route's actions, narrowed for a sanctions match, without `escalate`
 * (the agent's alone).
 * @param evidence - the case evidence
 * @returns the actions
 */
export function reviewerActions(evidence: EvidenceBundle): readonly ReviewerAction[] {
  return reviewerActionsOf(allowedActions(evidence))
}

/**
 * Whether each approval of this proposal must carry a note: releasing the funds of a sanctions match says why the
 * match was a false positive.
 * @param action - the proposed fix
 * @param evidence - the case evidence
 * @returns true when an approval without a note is refused
 */
export function approvalNeedsNote(action: FixAction, evidence: EvidenceBundle): boolean {
  return action === FixAction.ReturnToSender && isSanctionsHold(evidence)
}
