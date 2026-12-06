import { ConflictError } from '../../../../contract/errors/app.errors'
import { CaseStatus, FixAction } from '../../../../contract/cases/case-enums.consts'
import { BlockCode, PolicyDecisionType } from '../../../../contract/gateway/policy-decision.types'
import { evaluateProposal } from '../../policy/proposal-policy/proposal-policy'
import { authorNameOf, policyActorOf, sourceOf, ProposalAuthorType } from '../../proposal-authors'
import { withRealValues, RealValuesType } from '../../proposal-detokenization/proposal-detokenization'

import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'
import type { PolicyAllowed } from '../../../../contract/gateway/policy-decision.types'
import type { ProposalAuthor } from '../../proposal-authors'

/** Case statuses a reviewer's proposal can start from. Rules and the agent work on a `processing` case. */
const HUMAN_PROPOSAL_STATUSES: readonly CaseStatus[] = [CaseStatus.NeedsReview, CaseStatus.Escalated]

/** What the gateway does with a submitted proposal. Decided before anything is written. */
export type SubmissionDecision = SubmissionBlocked | SubmissionEscalated | SubmissionAccepted

/** Tags of `SubmissionDecision`. */
export const SubmissionDecisionType = {
  SubmissionBlocked: 'submissionBlocked',
  SubmissionEscalated: 'submissionEscalated',
  SubmissionAccepted: 'submissionAccepted',
} as const

/** Detokenizing or policy refused the proposal. */
export interface SubmissionBlocked {
  readonly type: typeof SubmissionDecisionType.SubmissionBlocked
  readonly reason: string
  /** Rules and the agent hand a blocked case to a person. A reviewer's case stays where it is. */
  readonly escalatesCase: boolean
  /** A resend matched sanctions screening: the case moves to compliance and is held (`heldForSanctions`). */
  readonly holdsForCompliance: boolean
}

/** An allowed `escalate`: the case moves to `escalated` and nothing is stored for review. */
export interface SubmissionEscalated {
  readonly type: typeof SubmissionDecisionType.SubmissionEscalated
  readonly reason: string
}

/** The proposal is stored for review. */
export interface SubmissionAccepted {
  readonly type: typeof SubmissionDecisionType.SubmissionAccepted
  readonly policy: PolicyAllowed
}

/**
 * Checks that a case takes a proposal from this author: reviewers act on `needs_review` or `escalated` cases,
 * rules and the agent on a `processing` case.
 * @param author - who submits
 * @param status - the case status
 * @throws ConflictError when the case is in any other status
 */
export function checkCaseTakesProposal(author: ProposalAuthor, status: CaseStatus): void {
  const allowed =
    author.type === ProposalAuthorType.HumanAuthor
      ? HUMAN_PROPOSAL_STATUSES.includes(status)
      : status === CaseStatus.Processing

  if (!allowed) throw new ConflictError(`A ${status} case does not take a proposal from ${authorNameOf(author)}`)
}

function blocked(author: ProposalAuthor, reason: string, holdsForCompliance = false): SubmissionBlocked {
  return {
    type: SubmissionDecisionType.SubmissionBlocked,
    reason,
    escalatesCase: author.type !== ProposalAuthorType.HumanAuthor,
    holdsForCompliance,
  }
}

/**
 * Decides what happens to a submitted proposal: an agent proposal is detokenized, then policy runs. An allowed
 * `escalate` escalates the case, any other allowed proposal is stored for review.
 * @param proposal - the proposal as submitted (tokens for the agent)
 * @param author - who submits
 * @param evidence - the case evidence
 * @returns blocked with the reason, escalated, or accepted with the policy decision
 * @throws ValidationError when the detokenized proposal is no longer valid
 */
export function decideSubmission(
  proposal: Proposal,
  author: ProposalAuthor,
  evidence: EvidenceBundle,
): SubmissionDecision {
  const real = withRealValues(proposal, sourceOf(author), evidence)

  if (real.type === RealValuesType.DetokenizeFailure) return blocked(author, real.reason)

  const policy = evaluateProposal({ proposal: real.proposal, evidence, proposer: policyActorOf(author) })

  if (policy.type === PolicyDecisionType.PolicyBlocked)
    return blocked(author, policy.reason, policy.code === BlockCode.SanctionsMatch)

  if (real.proposal.action === FixAction.Escalate)
    return { type: SubmissionDecisionType.SubmissionEscalated, reason: real.proposal.params.reason }

  return { type: SubmissionDecisionType.SubmissionAccepted, policy }
}
