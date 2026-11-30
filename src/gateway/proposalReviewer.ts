import type { LedgerEntry } from '../ledger/ledgerTypes'
import type { CaseStatus } from '../types/caseStatus'
import type { PaymentId, ProposalId, TransactionId } from '../types/entityIds'
import type { FixAction } from '../types/fixAction'
import type { BlockCode, UserActor } from './policy'

/** How reviewers decide on open proposals. The gateway implements it (T3.1) and the `/api` routes call it. */
export interface ProposalReviewer {
  /**
   * Records an approval. The last approval a proposal needs carries the fix out in the same database
   * transaction: the posting, the proposal and case status, and the audit entry.
   * @param request - the proposal and the reviewer
   * @returns the progress, the executed fix, or why the reviewer may not approve
   * @throws NotFoundError when the proposal does not exist
   * @throws ConflictError when the proposal is no longer open, the case has moved on, or the reviewer already decided
   */
  approve(request: ApproveProposalRequest): Promise<ApprovalOutcome>

  /**
   * Rejects a proposal: the case moves to `escalated`, so a reviewer can pick another action.
   * @param request - the proposal, the reviewer and the note
   * @returns the rejection, or why the reviewer may not reject
   * @throws NotFoundError when the proposal does not exist
   * @throws ValidationError when the note is empty
   * @throws ConflictError when the proposal is no longer open, the case has moved on, or the reviewer already decided
   */
  reject(request: RejectProposalRequest): Promise<RejectionOutcome>

  /**
   * Shows the ledger entries an open proposal would post, without posting. Equal to what approval posts.
   * @param proposalId - the proposal
   * @returns the entries (empty for a fix that moves no money), or the invalidation when the proposal's tokens no longer resolve
   * @throws NotFoundError when the proposal does not exist
   * @throws ConflictError when the proposal is no longer open
   */
  preview(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated>

  /**
   * The same dry run for a read (the case detail): no lock and no write. A proposal whose tokens no longer resolve
   * is reported as `proposalInvalidated` but not rejected, and its case is not escalated: that happens only in
   * `approve`, `reject` and `preview`.
   * @param proposalId - the proposal
   * @throws NotFoundError when the proposal does not exist
   * @throws ConflictError when the proposal is no longer open
   */
  peek(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated>
}

/** An approval to record. The reviewer comes from the session. */
export interface ApproveProposalRequest {
  readonly proposalId: ProposalId
  readonly approver: UserActor
}

/** A rejection to record. */
export interface RejectProposalRequest {
  readonly proposalId: ProposalId
  readonly reviewer: UserActor
  /** Why, shown to the next reviewer. Required. */
  readonly note: string
}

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
