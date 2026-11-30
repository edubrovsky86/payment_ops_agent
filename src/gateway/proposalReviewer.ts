import type { ProposalId } from '../../contract/ids/entityIds'
import type { ApprovalOutcome, FixPreview, ProposalInvalidated, RejectionOutcome } from './proposalOutcomes'
import type { UserActor } from './policy'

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
