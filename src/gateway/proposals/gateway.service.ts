import { CaseRepository } from '../../cases'
import { AuditLogRepository } from '../../cases'
import { NotFoundError } from '../../../contract/errors/app.errors'
import { RealValuesType } from '../proposal-detokenization/proposal-detokenization'
import { openProposal } from './open-proposal'
import { previewFix } from './fix-plan/fix-preview'
import { PaymentResolutionRepository } from './payment-resolution.repository'
import { ProposalDecisions } from './decisions/proposal-decisions'
import { ProposalOutcomeType } from './decisions/decision-outcome.types'
import { ProposalRepository } from './proposal.repository'
import { ProposalSubmission } from './submission/proposal-submission'
import { RailAccountDirectory } from '../../ledger'

import type { Database } from '../../db'
import type { LedgerReader, LedgerWriter } from '../../ledger'
import type { ResendPaymentRepository } from '../../payments'
import type { CaseId, ProposalId } from '../../../contract/ids/entity-ids.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { Transaction } from 'kysely'
import type { DB } from '../../db'
import type { UserActor } from '../policy/policy-actor'
import type { ProposalAuthor } from '../proposal-authors'
import type { ApprovalOutcome, ProposalInvalidated, RejectionOutcome } from './decisions/decision-outcome.types'
import type { FixPreview } from './fix-plan/fix-preview'
import type { SubmittedProposal } from './submission/proposal-submission'

/**
 * The gateway as its callers see it: the only door through which a proposal enters the system, and the only way
 * reviewers decide on one. `GatewayService` implements it; the case processor and the `/api` services depend on
 * this interface so their unit tests can use `MockGateway`.
 */
export interface Gateway {
  /**
   * Detokenizes, checks policy and stores an acceptable proposal for review, or reports why it was blocked or
   * escalated. Writes the audit log in one database transaction with the status change.
   * @param request - the proposal, its case and its author
   * @returns what the gateway did with the proposal
   * @throws NotFoundError when the case does not exist
   * @throws ConflictError when the case is not in a status the author can propose from, or moved on meanwhile
   */
  submit(request: SubmitProposalRequest): Promise<SubmittedProposal>

  /**
   * Records an approval. The last approval a proposal needs carries the fix out in the same database
   * transaction: the posting, the proposal and case status, and the audit entry. Policy runs again first: a proposal
   * it no longer allows (for example a resend whose beneficiary screening now matches) is invalidated, its case
   * escalated and the block audited, and nothing is posted.
   * @param request - the proposal and the reviewer
   * @returns the progress, the executed fix, the invalidation, why the reviewer may not approve, or a replay of their
   *   earlier approval
   * @throws NotFoundError when the proposal does not exist or belongs to another case
   * @throws ProposalChangedError when the proposal is no longer open (superseded by an edit, or decided)
   * @throws ConflictError when the case has moved on, or the reviewer already decided
   */
  approve(request: ApproveProposalRequest): Promise<ApprovalOutcome>

  /**
   * Rejects a proposal: the case moves to `escalated`, so a reviewer can pick another action.
   * @param request - the proposal, the reviewer and the note
   * @returns the rejection, why the reviewer may not reject, or a replay of their earlier rejection
   * @throws NotFoundError when the proposal does not exist or belongs to another case
   * @throws ValidationError when the note is empty
   * @throws ProposalChangedError when the proposal is no longer open (superseded by an edit, or decided)
   * @throws ConflictError when the case has moved on, or the reviewer already decided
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

/** A proposal to put in front of the gateway. Parameters of an agent proposal hold tokens, not real values. */
export interface SubmitProposalRequest {
  readonly caseId: CaseId
  readonly proposal: Proposal
  readonly author: ProposalAuthor
  /**
   * The case processor that holds the lease. Required for rules and agent authors: the case must be `processing`
   * with this holder and an unexpired lease, otherwise the call throws `ConflictError` and writes nothing.
   * Reviewers do not need it.
   */
  readonly lockedBy?: string
}

/** An approval to record. The reviewer comes from the session. */
export interface ApproveProposalRequest {
  /** The case the reviewer is on. A proposal of another case is not found. */
  readonly caseId: CaseId
  /**
   * The proposal the reviewer saw. Only that one is approved: once superseded or decided, the call is refused,
   * unless this reviewer made this same decision already (a retry, answered as a replay).
   */
  readonly proposalId: ProposalId
  readonly approver: UserActor
  /** The reviewer's optional remark, stored with the approval and shown in the audit trail. */
  readonly note?: string
}

/** A rejection to record. */
export interface RejectProposalRequest {
  /** The case the reviewer is on, as for an approval. */
  readonly caseId: CaseId
  /** The proposal the reviewer saw, as for an approval. */
  readonly proposalId: ProposalId
  readonly reviewer: UserActor
  /** Why, shown to the next reviewer. Required. */
  readonly note: string
}

/** What the gateway is built from. */
export interface GatewayDependencies {
  readonly db: Database
  readonly ledger: LedgerWriter
  readonly accounts: LedgerReader
  /** Stores the payment of a `resend_corrected` fix inside the gateway's transaction. */
  readonly resendPayments: ResendPaymentRepository
}

/**
 * The gateway: the only code that turns a proposal into ledger entries. Every call is one database transaction,
 * so a posting, the proposal and case status and the audit entry commit together or not at all.
 */
export class GatewayService implements Gateway {
  constructor(private readonly _deps: GatewayDependencies) {
    this._railAccounts = new RailAccountDirectory(_deps.accounts)
  }

  public async submit(request: SubmitProposalRequest): Promise<SubmittedProposal> {
    return this._deps.db
      .transaction()
      .execute((trx) =>
        new ProposalSubmission(new CaseRepository(trx), new ProposalRepository(trx), new AuditLogRepository(trx)).run(
          request,
        ),
      )
  }

  public async approve(request: ApproveProposalRequest): Promise<ApprovalOutcome> {
    await this._railAccounts.load()
    return this._deps.db.transaction().execute((trx) => this._decisions(trx).approve(request))
  }

  public async reject(request: RejectProposalRequest): Promise<RejectionOutcome> {
    return this._deps.db.transaction().execute((trx) => this._decisions(trx).reject(request))
  }

  public async preview(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    await this._railAccounts.load()
    return this._deps.db.transaction().execute((trx) => this._decisions(trx).preview(proposalId))
  }

  /** The dry run for a read: no lock, no transaction, no write. Only approve, reject and preview invalidate. */
  public async peek(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    await this._railAccounts.load()

    const stored = await new ProposalRepository(this._deps.db).find(proposalId)

    if (stored === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)

    const record = await new CaseRepository(this._deps.db).findCase(stored.caseId)

    if (record === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)

    const open = openProposal(stored, record)

    if (open.type === RealValuesType.DetokenizeFailure)
      return { type: ProposalOutcomeType.ProposalInvalidated, reason: open.reason }

    return previewFix(open, this._railAccounts.forRail(record.evidence.payment.rail))
  }

  private _decisions(trx: Transaction<DB>): ProposalDecisions {
    return new ProposalDecisions({
      trx,
      cases: new CaseRepository(trx),
      proposals: new ProposalRepository(trx),
      audit: new AuditLogRepository(trx),
      ledger: this._deps.ledger.withTransaction(trx),
      payments: new PaymentResolutionRepository(trx),
      resendPayments: this._deps.resendPayments,
      railAccounts: this._railAccounts,
    })
  }

  private readonly _railAccounts: RailAccountDirectory
}
