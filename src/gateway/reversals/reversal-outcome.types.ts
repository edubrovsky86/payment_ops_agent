import type { ReversalRequestId, TransactionId } from '../../../contract/ids/entity-ids.types'
import type { ReversalRefusalCode } from './reversal-policy'

/** Tags of the reversal outcomes. */
export const ReversalOutcomeType = {
  ReversalRequested: 'reversalRequested',
  ReversalRefused: 'reversalRefused',
  ReversalApprovalRecorded: 'reversalApprovalRecorded',
  ReversalPosted: 'reversalPosted',
  ReversalRejected: 'reversalRejected',
  ReversalInvalidated: 'reversalInvalidated',
  ReversalDecisionReplayed: 'reversalDecisionReplayed',
} as const

/** The request is open (or was already, for a replayed idempotency key). */
export interface ReversalRequested {
  readonly type: typeof ReversalOutcomeType.ReversalRequested
  readonly requestId: ReversalRequestId
}

/** The gateway refused the request or the decision. The refusal is audited and nothing else changed. */
export interface ReversalRefused {
  readonly type: typeof ReversalOutcomeType.ReversalRefused
  readonly code: ReversalRefusalCode
  readonly reason: string
}

/** The approval is stored and the request needs another one. */
export interface ReversalApprovalRecorded {
  readonly type: typeof ReversalOutcomeType.ReversalApprovalRecorded
  readonly requestId: ReversalRequestId
  readonly approvals: number
  readonly approvalsRequired: number
}

/** The last approval arrived and the reversal is posted. */
export interface ReversalPosted {
  readonly type: typeof ReversalOutcomeType.ReversalPosted
  readonly requestId: ReversalRequestId
  readonly reversalId: TransactionId
}

/** An approver rejected the request (or the requester withdrew it). */
export interface ReversalRejected {
  readonly type: typeof ReversalOutcomeType.ReversalRejected
  readonly requestId: ReversalRequestId
}

/**
 * On the last approval the reversal was no longer allowed (a customer spent the money meanwhile): the gateway closed
 * the request as rejected, audited why, and posted nothing.
 */
export interface ReversalInvalidated {
  readonly type: typeof ReversalOutcomeType.ReversalInvalidated
  readonly requestId: ReversalRequestId
  readonly reason: string
}

/** This reviewer already made this decision: a retry after a lost response. Nothing was written. */
export interface ReversalDecisionReplayed {
  readonly type: typeof ReversalOutcomeType.ReversalDecisionReplayed
  readonly requestId: ReversalRequestId
}

/** What came of a reversal request. */
export type ReversalRequestOutcome = ReversalRequested | ReversalRefused

/** What came of an approval. */
export type ReversalApprovalOutcome =
  ReversalApprovalRecorded | ReversalPosted | ReversalRefused | ReversalInvalidated | ReversalDecisionReplayed

/** What came of a rejection. */
export type ReversalRejectionOutcome = ReversalRejected | ReversalDecisionReplayed
