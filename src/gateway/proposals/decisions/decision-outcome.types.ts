import type { CaseStatus, FixAction } from '../../../../contract/cases/case-enums.consts'
import type { PaymentId, TransactionId } from '../../../../contract/ids/entity-ids.types'
import type { BlockCode } from '../../../../contract/gateway/policy-decision.types'

/** What the gateway did with an approval. */
export type ApprovalOutcome =
  ApprovalRecorded | ProposalExecuted | ApprovalRefused | ProposalInvalidated | DecisionReplayed

/** Tags of `ApprovalOutcome` and `RejectionOutcome`. */
export const ProposalOutcomeType = {
  ApprovalRecorded: 'approvalRecorded',
  ProposalExecuted: 'proposalExecuted',
  ApprovalRefused: 'approvalRefused',
  ProposalInvalidated: 'proposalInvalidated',
  ProposalRejected: 'proposalRejected',
  DecisionReplayed: 'decisionReplayed',
} as const

/** The approval is stored, and the proposal needs more ("1 of 2"). */
export interface ApprovalRecorded {
  readonly type: typeof ProposalOutcomeType.ApprovalRecorded
  readonly approvals: number
  readonly approvalsRequired: number
}

/** The last approval arrived and the fix was carried out. */
export interface ProposalExecuted {
  readonly type: typeof ProposalOutcomeType.ProposalExecuted
  readonly action: FixAction
  /** `closed` after a posted fix, `awaiting_info` after a `request_info`. */
  readonly caseStatus: CaseStatus
  /** The ledger transaction of the fix. Absent when no money moved. */
  readonly transactionId?: TransactionId
  /** The new payment of a `resend_corrected`, still `created`: the caller sends it to its rail. */
  readonly resentPaymentId?: PaymentId
}

/** Policy does not let this reviewer decide. The refusal is in the audit log and nothing else changed. */
export interface ApprovalRefused {
  readonly type: typeof ProposalOutcomeType.ApprovalRefused
  readonly code: BlockCode
  readonly reason: string
}

/** What the gateway did with a rejection. */
export type RejectionOutcome = ProposalRejected | ApprovalRefused | ProposalInvalidated | DecisionReplayed

/**
 * The stored proposal could no longer be given real values (for example an unknown token). The gateway rejected
 * the proposal, escalated the case and audited a `blocked` entry. Nothing was posted.
 */
export interface ProposalInvalidated {
  readonly type: typeof ProposalOutcomeType.ProposalInvalidated
  readonly reason: string
}

/** The proposal is rejected and the case is `escalated`. */
export interface ProposalRejected {
  readonly type: typeof ProposalOutcomeType.ProposalRejected
}

/**
 * This reviewer already made this same decision on the proposal: a retry after a lost response. Nothing was written;
 * the caller answers with the case as it stands.
 */
export interface DecisionReplayed {
  readonly type: typeof ProposalOutcomeType.DecisionReplayed
}
