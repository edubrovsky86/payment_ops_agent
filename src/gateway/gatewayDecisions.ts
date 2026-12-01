import { ConflictError } from '../errors'
import { ApprovalDecision, ProposalStatus } from '../../contract/gateway/proposal'
import { CaseRoute, CaseStatus, FixAction } from '../../contract/cases/caseEnums'
import { BlockCode, PolicyDecisionType } from '../../contract/gateway/policyDecision'
import { ApprovalCheckType, evaluateApproval, evaluateProposal } from './policy'
import { authorNameOf, policyActorOf, sourceOf, storedPolicyActor, ProposalAuthorType } from './proposalAuthors'
import { withRealValues, RealValuesType } from './proposalDetokenization'
import { ProposalOutcomeType } from './proposalOutcomes'
import { PROPOSAL_CHANGED_ERROR_CODE } from '../../contract/api/caseActionApi'

import type { CaseRecord } from '../cases/caseStore'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { Proposal } from '../../contract/gateway/proposal'
import type { PolicyAllowed, PolicyDecision } from '../../contract/gateway/policyDecision'
import type { UserActor } from './policy'
import type { ProposalAuthor } from './proposalAuthors'
import type { DetokenizeFailure } from './proposalDetokenization'
import type { ApprovalRefused } from './proposalOutcomes'
import type { StoredProposal } from './proposalRepository'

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

/** Tags of `OpenProposal`. */
export const OpenProposalType = {
  OpenProposal: 'openProposal',
} as const

/** An open proposal, its case, and the proposal with real values. */
export interface OpenProposal {
  readonly type: typeof OpenProposalType.OpenProposal
  readonly stored: StoredProposal
  readonly record: CaseRecord
  readonly real: Proposal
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

/**
 * The reviewer decided on a proposal that is no longer open: someone superseded it with an edit or decided it
 * first. Reviewers approve the instruction they saw, so the decision is refused and nothing changes.
 */
export class ProposalChangedError extends ConflictError {
  constructor(public readonly proposalStatus: ProposalStatus) {
    super(
      `The proposal changed since you opened it (it is now ${proposalStatus}). Review the current proposal.`,
      undefined,
      PROPOSAL_CHANGED_ERROR_CODE,
    )
  }
}

/**
 * Checks that a stored proposal can still be decided on, and gives it real values.
 * @param stored - the proposal as stored
 * @param record - its case
 * @returns the open proposal, or why its tokens no longer resolve
 * @throws ProposalChangedError when the proposal is no longer open
 * @throws ConflictError when its case is not `needs_review`
 */
export function openProposal(stored: StoredProposal, record: CaseRecord): OpenProposal | DetokenizeFailure {
  if (stored.status !== ProposalStatus.Open) throw new ProposalChangedError(stored.status)
  if (record.status !== CaseStatus.NeedsReview) throw new ConflictError(`The case is ${record.status}`)

  const real = withRealValues(stored.proposal, stored.author.source, record.evidence)

  if (real.type === RealValuesType.DetokenizeFailure) return real

  return { type: OpenProposalType.OpenProposal, stored, record, real: real.proposal }
}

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

/**
 * The evidence of a case held for compliance after a proposed resend matched sanctions screening: route `compliance`
 * and `sanctionsHold`, so policy treats it as a sanctions match and ops no longer sees it.
 * @param evidence - the case evidence
 * @returns the evidence to store with the route change
 */
export function heldForSanctions(evidence: EvidenceBundle): EvidenceBundle {
  return { ...evidence, route: CaseRoute.Compliance, sanctionsHold: true }
}

function blocked(author: ProposalAuthor, reason: string, holdsForCompliance = false): SubmissionBlocked {
  return {
    type: SubmissionDecisionType.SubmissionBlocked,
    reason,
    escalatesCase: author.type !== ProposalAuthorType.HumanAuthor,
    holdsForCompliance,
  }
}
