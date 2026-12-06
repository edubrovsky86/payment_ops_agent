import { ConflictError, NotFoundError, ValidationError } from '../../../../contract/errors/app.errors'
import { assertNever } from '../../../../contract/errors/assert-never'
import { LedgerKey } from '../../../ledger'
import { ApprovalDecision, ProposalStatus } from '../../../../contract/gateway/proposal.types'
import { AuditDecision, CaseStatus } from '../../../../contract/cases/case-enums.consts'
import { BlockCode, PolicyDecisionType } from '../../../../contract/gateway/policy-decision.types'
import { approvalNeedsNote } from '../../policy/proposal-policy/proposal-policy'
import { previousDecision } from '../../policy/approval-policy'
import { approvalPolicy, reviewerRefusal } from './reviewer-checks'
import { heldForSanctions } from '../../policy/sanctions-hold'
import { openProposal } from '../open-proposal'
import { FixPlanType, planFix } from '../fix-plan/fix-plan'
import { previewFix } from '../fix-plan/fix-preview'
import { RealValuesType } from '../../proposal-detokenization/proposal-detokenization'
import { GatewayEvent } from '../gateway-event.consts'
import { ProposalOutcomeType } from './decision-outcome.types'
import { INVALIDATION_ACTOR } from '../../proposal-authors'

import type {
  ApprovalRecorded,
  ApprovalRefused,
  ProposalExecuted,
  ProposalInvalidated,
  ApprovalOutcome,
  RejectionOutcome,
} from './decision-outcome.types'
import type { FixPreview } from '../fix-plan/fix-preview'
import type { Transaction } from 'kysely'
import type { AuditLogRepository } from '../../../cases'
import type { CaseRecord } from '../../../cases'
import type { CaseRepository } from '../../../cases'
import type { DB } from '../../../db'
import type { LedgerWriter } from '../../../ledger'
import type { ResendPaymentRepository } from '../../../payments'
import type { CaseId, PaymentId, ProposalId, TransactionId } from '../../../../contract/ids/entity-ids.types'
import type { OpenProposal } from '../open-proposal'
import type { FixPosting } from '../fix-plan/fix-posting'
import type { UserActor } from '../../policy/policy-actor'
import type { PolicyBlocked } from '../../../../contract/gateway/policy-decision.types'
import type { ApproveProposalRequest, RejectProposalRequest } from '../gateway.service'
import type { PaymentResolutionRepository } from '../payment-resolution.repository'
import type { RailAccountDirectory } from '../../../ledger'
import type { ProposalRepository } from '../proposal.repository'

/** Case statuses a decision on a proposal can lead to. */
type DecidedCaseStatus = Exclude<CaseStatus, typeof CaseStatus.Processing>

/** What `ProposalDecisions` is built from. All of it is bound to the same open database transaction. */
export interface ProposalDecisionDependencies {
  readonly trx: Transaction<DB>
  readonly cases: CaseRepository
  readonly proposals: ProposalRepository
  readonly audit: AuditLogRepository
  /** Bound to `trx`, so a posting commits or rolls back with the other writes. */
  readonly ledger: LedgerWriter
  readonly payments: PaymentResolutionRepository
  readonly resendPayments: ResendPaymentRepository
  readonly railAccounts: RailAccountDirectory
}

/** A proposal and its case, read under the case lock. */
type LockedProposal = Pick<OpenProposal, 'stored' | 'record'>

/** A recorded approval: who, and their note if they wrote one. */
interface Approval {
  readonly approver: UserActor
  readonly note: string | undefined
}

/** The result of a fix: where the case goes, and what moved. */
type Execution = Pick<ProposalExecuted, 'transactionId' | 'resentPaymentId'> & {
  readonly caseStatus: DecidedCaseStatus
}

/** The audit reason of an approval, with the reviewer's note so the trail shows it. */
function withNote(reason: string, note: string | undefined): string {
  return note === undefined ? reason : `${reason}. Note: ${note}`
}

/**
 * Approvals and rejections, inside the caller's database transaction. Every decision on a case runs under a lock
 * on the case row, so two reviewers deciding at once are handled one after the other. The decisions themselves
 * are the pure functions in `../open-proposal.ts`, `reviewer-checks.ts` and `../fix-plan/`; this class reads and writes around them.
 */
export class ProposalDecisions {
  constructor(private readonly _deps: ProposalDecisionDependencies) {}

  /** See `Gateway.approve`. */
  public async approve(request: ApproveProposalRequest): Promise<ApprovalOutcome> {
    const locked = await this._lock(request.proposalId, request.caseId)

    const previous = await this._previousDecision(locked, request.approver)

    if (previous === ApprovalDecision.Approve) return { type: ProposalOutcomeType.DecisionReplayed }

    const open = await this._open(locked)

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    // Policy runs again on approval: a proposal it no longer allows (a resend to a name now listed) never executes.
    const policy = approvalPolicy(open)

    if (policy.type === PolicyDecisionType.PolicyBlocked) return this._invalidateBlocked(open, policy)

    const refusal = reviewerRefusal(open, request.approver, ApprovalDecision.Approve)

    if (refusal) return this._refuse(open, request.approver, refusal)

    const note = request.note?.trim() || undefined

    if (note === undefined && approvalNeedsNote(open.real.action, open.record.evidence)) {
      throw new ValidationError('Releasing the funds of a sanctions match needs a note on each approval')
    }

    const recorded =
      previous === undefined &&
      (await this._deps.proposals.recordApproval({
        proposalId: open.stored.id,
        reviewer: request.approver.name,
        decision: ApprovalDecision.Approve,
        ...(note === undefined ? {} : { note }),
      }))

    if (!recorded) throw new ConflictError(`${request.approver.name} already decided on this proposal`)

    const approvals = await this._deps.proposals.countApprovals(open.stored.id)
    const { approvalsRequired } = policy
    const approval = { approver: request.approver, note }

    if (approvals < approvalsRequired) return this._recordProgress(open, approval, { approvals, approvalsRequired })

    return this._execute(open, approval)
  }

  /** See `Gateway.preview`. */
  public async preview(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    const open = await this._open(await this._lock(proposalId))

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    return previewFix(open, this._deps.railAccounts.forRail(open.record.evidence.payment.rail))
  }

  /** See `Gateway.reject`. */
  public async reject(request: RejectProposalRequest): Promise<RejectionOutcome> {
    if (request.note.trim() === '') throw new ValidationError('A rejection needs a note')

    const locked = await this._lock(request.proposalId, request.caseId)

    const previous = await this._previousDecision(locked, request.reviewer)

    if (previous === ApprovalDecision.Reject) return { type: ProposalOutcomeType.DecisionReplayed }

    const open = await this._open(locked)

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    const refusal = reviewerRefusal(open, request.reviewer, ApprovalDecision.Reject)

    if (refusal) return this._refuse(open, request.reviewer, refusal)

    const recorded =
      previous === undefined &&
      (await this._deps.proposals.recordApproval({
        proposalId: open.stored.id,
        reviewer: request.reviewer.name,
        decision: ApprovalDecision.Reject,
        note: request.note,
      }))

    if (!recorded) throw new ConflictError(`${request.reviewer.name} already decided on this proposal`)
    await this._finish(open, ProposalStatus.Rejected, CaseStatus.Escalated)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: request.reviewer.name,
      event: GatewayEvent.ProposalRejected,
      action: open.real.action,
      decision: AuditDecision.Allowed,
      reason: request.note,
    })

    return { type: ProposalOutcomeType.ProposalRejected }
  }

  /**
   * Locks the proposal's case and reads both under the lock. With `caseId`, a proposal of another case is not found,
   * so a reviewer cannot decide on a case they were not shown.
   */
  private async _lock(proposalId: ProposalId, caseId?: CaseId): Promise<LockedProposal> {
    // The first read finds the case id to lock. The second, under the lock, sees what a concurrent decision wrote. Do not merge them.
    const first = await this._deps.proposals.find(proposalId)

    if (first === undefined || (caseId !== undefined && first.caseId !== caseId))
      throw new NotFoundError(`Proposal not found: ${proposalId}`)
    await this._deps.proposals.lockCase(first.caseId)

    const stored = await this._deps.proposals.find(proposalId)
    const record = await this._deps.cases.findCase(first.caseId)

    if (stored === undefined || record === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)

    return { stored, record }
  }

  /**
   * The decision this reviewer already made on the proposal, matched as the four-eyes check matches names. The same
   * decision again is a retry after a lost response, answered without writing; the other one is a conflict.
   */
  private async _previousDecision(locked: LockedProposal, reviewer: UserActor): Promise<ApprovalDecision | undefined> {
    return previousDecision(await this._deps.proposals.listDecisions(locked.stored.id), reviewer.name)
  }

  private async _open(locked: LockedProposal): Promise<OpenProposal | ProposalInvalidated> {
    const open = openProposal(locked.stored, locked.record)

    if (open.type === RealValuesType.DetokenizeFailure) return this._invalidate(locked, open.reason)

    return open
  }

  /** Invalidates a proposal policy no longer allows; a resend to a listed party also holds the case for compliance. */
  private async _invalidateBlocked(open: OpenProposal, policy: PolicyBlocked): Promise<ProposalInvalidated> {
    const invalidated = await this._invalidate(open, policy.reason)

    if (policy.code === BlockCode.SanctionsMatch) {
      await this._deps.cases.reroute(open.record.id, heldForSanctions(open.record.evidence))
    }

    return invalidated
  }

  /** Rejects a proposal that cannot be trusted any more, escalates the case and audits it. */
  private async _invalidate(
    open: Pick<OpenProposal, 'stored' | 'record'>,
    reason: string,
  ): Promise<ProposalInvalidated> {
    await this._finish(open, ProposalStatus.Rejected, CaseStatus.Escalated)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: INVALIDATION_ACTOR,
      event: GatewayEvent.ProposalBlocked,
      action: open.stored.proposal.action,
      decision: AuditDecision.Blocked,
      reason,
    })

    return { type: ProposalOutcomeType.ProposalInvalidated, reason }
  }

  /** Audits and returns the refusal when policy does not let the reviewer decide. */
  private async _refuse(open: OpenProposal, reviewer: UserActor, refusal: ApprovalRefused): Promise<ApprovalRefused> {
    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: reviewer.name,
      event: GatewayEvent.ApprovalBlocked,
      action: open.real.action,
      decision: AuditDecision.Blocked,
      reason: refusal.reason,
    })

    return refusal
  }

  private async _recordProgress(
    open: OpenProposal,
    approval: Approval,
    progress: Pick<ApprovalRecorded, 'approvals' | 'approvalsRequired'>,
  ): Promise<ApprovalRecorded> {
    await this._moveCase(open.record, CaseStatus.NeedsReview)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: approval.approver.name,
      event: GatewayEvent.ApprovalRecorded,
      action: open.real.action,
      decision: AuditDecision.Allowed,
      reason: withNote(`${progress.approvals} of ${progress.approvalsRequired} approvals`, approval.note),
    })

    return {
      type: ProposalOutcomeType.ApprovalRecorded,
      approvals: progress.approvals,
      approvalsRequired: progress.approvalsRequired,
    }
  }

  private async _execute(open: OpenProposal, approval: Approval): Promise<ProposalExecuted> {
    const execution = await this._carryOut(open)

    await this._finish(open, ProposalStatus.Approved, execution.caseStatus)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: approval.approver.name,
      event: GatewayEvent.ProposalExecuted,
      action: open.real.action,
      decision: AuditDecision.Allowed,
      reason: withNote('Last required approval recorded, fix carried out', approval.note),
      ...(execution.transactionId === undefined ? {} : { reference: execution.transactionId }),
    })

    return { type: ProposalOutcomeType.ProposalExecuted, action: open.real.action, ...execution }
  }

  private async _carryOut(open: OpenProposal): Promise<Execution> {
    const plan = planFix(open, this._deps.railAccounts.forRail(open.record.evidence.payment.rail))

    switch (plan.type) {
      case FixPlanType.ReturnFix: {
        const transactionId = await this._postFix(open, plan.posting, open.record.evidence.payment.id)
        return { caseStatus: plan.caseStatus, transactionId }
      }
      case FixPlanType.ResendFix: {
        const resentPaymentId = await this._deps.resendPayments.createResend(plan.resend, this._deps.trx)
        const transactionId = await this._postFix(open, plan.posting, resentPaymentId)
        return { caseStatus: plan.caseStatus, transactionId, resentPaymentId }
      }
      case FixPlanType.InfoRequestFix:
        return { caseStatus: plan.caseStatus }
      default:
        return assertNever(plan)
    }
  }

  /** Posts the fix's entries under the proposal's idempotency key and resolves the failed payment. */
  private async _postFix(
    open: OpenProposal,
    posting: FixPosting,
    referencePaymentId: PaymentId,
  ): Promise<TransactionId> {
    const transaction = await this._deps.ledger.post({
      entries: posting.entries,
      idempotencyKey: LedgerKey.proposalPost(open.stored.id),
      reason: posting.reason,
      reference: { paymentId: referencePaymentId, caseId: open.record.id },
    })

    await this._deps.payments.resolve(open.record.evidence.payment.id)

    return transaction.id
  }

  private async _finish(
    open: Pick<OpenProposal, 'stored' | 'record'>,
    status: ProposalStatus,
    caseStatus: DecidedCaseStatus,
  ): Promise<void> {
    if (!(await this._deps.proposals.setStatus(open.stored.id, ProposalStatus.Open, status))) {
      throw new ConflictError('The proposal was decided meanwhile')
    }

    await this._moveCase(open.record, caseStatus)
  }

  private async _moveCase(record: CaseRecord, to: DecidedCaseStatus): Promise<void> {
    if (!(await this._deps.cases.transition({ caseId: record.id, from: CaseStatus.NeedsReview, to }))) {
      throw new ConflictError('The case moved on while the decision was recorded')
    }
  }
}
