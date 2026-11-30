import type { LedgerEntry } from '../ledger/ledgerTypes'
import type { CaseStatus } from '../../contract/cases/caseStatus'
import type { PaymentId, TransactionId } from '../../contract/ids/entityIds'
import type { FixAction } from '../../contract/cases/fixAction'
import type { BlockCode } from './policy'

/** What the gateway did with an approval. */
export type ApprovalOutcome = ApprovalRecorded | ProposalExecuted | ApprovalRefused | ProposalInvalidated

/** The approval is stored, and the proposal needs more ("1 of 2"). */
export interface ApprovalRecorded {
  readonly type: 'approvalRecorded'
  readonly approvals: number
  readonly approvalsRequired: number
}

/** The last approval arrived and the fix was carried out. */
export interface ProposalExecuted {
  readonly type: 'proposalExecuted'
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
  readonly type: 'approvalRefused'
  readonly code: BlockCode
  readonly reason: string
}

/** What the gateway did with a rejection. */
export type RejectionOutcome = ProposalRejected | ApprovalRefused | ProposalInvalidated

/**
 * The stored proposal could no longer be given real values (for example an unknown token). The gateway rejected
 * the proposal, escalated the case and audited a `blocked` entry. Nothing was posted.
 */
export interface ProposalInvalidated {
  readonly type: 'proposalInvalidated'
  readonly reason: string
}

/** The proposal is rejected and the case is `escalated`. */
export interface ProposalRejected {
  readonly type: 'proposalRejected'
}

/** The dry run of a proposal. */
export interface FixPreview {
  readonly type: 'fixPreview'
  readonly entries: readonly LedgerEntry[]
}
