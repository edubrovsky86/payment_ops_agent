import { ApprovalDecision } from '../../../../contract/gateway/proposal.types'
import { BlockCode } from '../../../../contract/gateway/policy-decision.types'
import { ApprovalCheckType, evaluateApproval } from '../../policy/approval-policy'
import { evaluateProposal } from '../../policy/proposal-policy/proposal-policy'
import { storedPolicyActor } from '../../proposal-authors'
import { ProposalOutcomeType } from './decision-outcome.types'
import type { OpenProposal } from '../open-proposal'

import type { PolicyDecision } from '../../../../contract/gateway/policy-decision.types'
import type { UserActor } from '../../policy/policy-actor'
import type { ApprovalRefused } from './decision-outcome.types'

/**
 * Whether policy refuses this reviewer's decision. The author may reject their own proposal: the rule is that
 * nobody approves their own work.
 * @param open - the proposal
 * @param reviewer - who decides
 * @param decision - approve or reject
 * @returns the refusal, or `undefined` when the reviewer may decide
 */
export function reviewerRefusal(
  open: OpenProposal,
  reviewer: UserActor,
  decision: ApprovalDecision,
): ApprovalRefused | undefined {
  const check = evaluateApproval({
    action: open.real.action,
    route: open.record.route,
    proposer: storedPolicyActor(open.stored.author, open.record.route),
    approver: reviewer,
  })

  if (check.type === ApprovalCheckType.ApprovalAllowed) return undefined
  if (decision === ApprovalDecision.Reject && check.code === BlockCode.AuthorCannotApprove) return undefined

  return { type: ProposalOutcomeType.ApprovalRefused, code: check.code, reason: check.reason }
}

/**
 * Policy on an open proposal as it stands at the time of the approval: how many approvals it needs, or why it is no
 * longer allowed (for example a resend whose beneficiary sanctions screening now matches). The caller invalidates a
 * blocked proposal, so an approval never carries out a fix policy refuses.
 * @param open - the proposal
 * @returns the policy decision
 */
export function approvalPolicy(open: OpenProposal): PolicyDecision {
  return evaluateProposal({
    proposal: open.real,
    evidence: open.record.evidence,
    proposer: storedPolicyActor(open.stored.author, open.record.route),
  })
}
