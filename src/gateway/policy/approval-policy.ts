import { BlockCode } from '../../../contract/gateway/policy-decision.types'
import { CaseRoute, FixAction } from '../../../contract/cases/case-enums.consts'
import { Role } from '../../../contract/auth/session.types'
import { PolicyActorType } from './policy-actor'

import type { ApprovalDecision } from '../../../contract/gateway/proposal.types'
import type { PolicyActor, UserActor } from './policy-actor'

/** A reviewer's attempt to approve an open proposal. */
export interface ApprovalRequest {
  readonly action: FixAction
  readonly route: CaseRoute
  readonly proposer: PolicyActor
  readonly approver: UserActor
}

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

/** Tags of `ApprovalCheck`. */
export const ApprovalCheckType = {
  ApprovalAllowed: 'approvalAllowed',
  ApprovalBlocked: 'approvalBlocked',
} as const

/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: typeof ApprovalCheckType.ApprovalAllowed
}

/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: typeof ApprovalCheckType.ApprovalBlocked
  readonly code: BlockCode
  readonly reason: string
}

/** One reviewer's stored decision on a proposal or a reversal request. */
export interface ReviewerDecision {
  readonly reviewer: string
  readonly decision: ApprovalDecision
}

function approvalBlocked(code: BlockCode, reason: string): ApprovalCheck {
  return { type: ApprovalCheckType.ApprovalBlocked, code, reason }
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase()
}

/**
 * Whether two display names are the same reviewer, ignoring case, surrounding spaces and Unicode compatibility forms.
 * Mock-auth identity is the display name (docs/decisions.md, 11), so this is the four-eyes comparison.
 */
export function isSameName(left: string, right: string): boolean {
  return normalizeName(left) === normalizeName(right)
}

/**
 * The decision this reviewer already made, compared by name as the four-eyes check does, so a retry after a lost
 * response is answered instead of counted twice, and a name respelled in case or surrounding spaces is one reviewer.
 * @param decisions - the stored decisions on the proposal or request
 * @param reviewer - the reviewer's display name
 */
export function previousDecision(
  decisions: readonly ReviewerDecision[],
  reviewer: string,
): ApprovalDecision | undefined {
  return decisions.find((stored) => isSameName(stored.reviewer, reviewer))?.decision
}

/**
 * Decides whether a reviewer may approve an open proposal: the role must fit the route, and the author of a
 * proposal cannot approve it. Whether the approval count is reached is the caller's job.
 */
export function evaluateApproval(request: ApprovalRequest): ApprovalCheck {
  const { action, route, proposer, approver } = request

  if (action === FixAction.Escalate) {
    return approvalBlocked(BlockCode.NoApprovalNeeded, 'An escalation needs no approval')
  }

  if (route === CaseRoute.Compliance && approver.role !== Role.Compliance) {
    return approvalBlocked(BlockCode.RoleNotPermitted, 'Compliance cases are approved by the compliance role only')
  }

  if (proposer.type === PolicyActorType.UserActor && isSameName(proposer.name, approver.name)) {
    return approvalBlocked(BlockCode.AuthorCannotApprove, 'The author of a proposal cannot approve it')
  }

  return { type: ApprovalCheckType.ApprovalAllowed }
}
