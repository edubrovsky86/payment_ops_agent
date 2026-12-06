import { ConflictError } from '../../../contract/errors/app.errors'
import { previousDecision } from '../policy/approval-policy'
import { ApprovalDecision } from '../../../contract/gateway/proposal.types'
import { ReversalRequestStatus } from '../../../contract/ledger/ledger-enums.consts'
import { ReversalOutcomeType } from './reversal-outcome.types'
import { REVERSAL_APPROVALS_REQUIRED } from './reversal-policy'

import type { UserActor } from '../policy/policy-actor'
import type { ReversalDecisionReplayed, ReversalRefused } from './reversal-outcome.types'
import type { ReversalRefusal } from './reversal-policy'
import type { NewReversalDecision, StoredReversalRequest } from './reversal-request.repository'

/** Where an approval leaves a request: how many approvals it has with this one, and whether that is the last required. */
export interface ApprovalCount {
  readonly approvals: number
  readonly isLast: boolean
}

/** The outcome of a refusal. */
export function refused(refusal: ReversalRefusal): ReversalRefused {
  return { type: ReversalOutcomeType.ReversalRefused, code: refusal.code, reason: refusal.reason }
}

/** The replay of this reviewer's earlier decision, or a conflict when they decided the other way. */
export function replayOf(
  stored: StoredReversalRequest,
  reviewer: UserActor,
  decision: ApprovalDecision,
): ReversalDecisionReplayed | undefined {
  const previous = previousDecision(stored.decisions, reviewer.name)

  if (previous === undefined) return undefined
  if (previous !== decision) throw new ConflictError(`${reviewer.name} already decided on this reversal request`)

  return { type: ReversalOutcomeType.ReversalDecisionReplayed, requestId: stored.id }
}

/**
 * @throws ConflictError when the request is no longer open
 */
export function assertOpen(stored: StoredReversalRequest): void {
  if (stored.status !== ReversalRequestStatus.Open) {
    throw new ConflictError(`The reversal request is already ${stored.status}`)
  }
}

/** The decision row to store for this reviewer, with the note trimmed and left out when blank. */
export function decisionRow(
  stored: StoredReversalRequest,
  decision: { readonly reviewer: UserActor; readonly note?: string | undefined },
  made: ApprovalDecision,
): NewReversalDecision {
  const note = decision.note?.trim() || undefined

  return {
    requestId: stored.id,
    reviewer: decision.reviewer.name,
    decision: made,
    ...(note === undefined ? {} : { note }),
  }
}

/** The audit reason of an approval, with the reviewer's note so the trail shows it. */
export function withNote(reason: string, note: string | undefined): string {
  const trimmed = note?.trim()

  return trimmed ? `${reason}. Note: ${trimmed}` : reason
}

/** Counts this reviewer's approval with the approvals already stored. */
export function countApproval(stored: StoredReversalRequest): ApprovalCount {
  const approvals = stored.decisions.filter((made) => made.decision === ApprovalDecision.Approve).length + 1

  return { approvals, isLast: approvals >= REVERSAL_APPROVALS_REQUIRED }
}
