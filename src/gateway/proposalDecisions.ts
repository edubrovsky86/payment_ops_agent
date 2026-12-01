import { ConflictError, NotFoundError, UnreachableError, ValidationError } from '../errors'
import { LedgerKey } from '../ledger/ledgerKey'
import { ApprovalDecision } from '../../contract/gateway/approvalDecision'
import { AuditDecision } from '../../contract/cases/auditDecision'
import { CaseStatus } from '../../contract/cases/caseStatus'
import { FixAction } from '../../contract/cases/fixAction'
import { ProposalStatus } from '../../contract/gateway/proposalStatus'
import { BlockCode, evaluateApproval, evaluateProposal } from './policy'
import { GatewayEvent } from './gatewayAuditEvents'
import { planFixPosting } from './fixPosting'
import { storedPolicyActor } from './proposalAuthors'
import { withRealValues, RealValuesType } from './proposalDetokenization'
import { buildResendRequest } from './resendPaymentCreator'
import { ProposalOutcomeType } from './proposalOutcomes'
import { PolicyDecisionType } from '../../contract/gateway/policyDecision'
import { ApprovalCheckType } from './policy/approvalCheck'

import type {
  ApprovalRecorded,
  ApprovalRefused,
  FixPreview,
  ProposalExecuted,
  ProposalInvalidated,
  ApprovalOutcome,
  RejectionOutcome,
} from './proposalOutcomes'
import type { Transaction } from 'kysely'
import type { AuditLogWriter } from '../cases/auditLogWriter'
import type { CaseRecord } from '../cases/caseRecord'
import type { CaseRepository } from '../cases/caseRepository'
import type { DB } from '../db/schema'
import type { LedgerWriter } from '../ledger/ledgerWriter'
import type { PaymentId, ProposalId } from '../../contract/ids/entityIds'
import type { Proposal } from '../../contract/gateway/proposal'
import type { ApprovalCheck, UserActor } from './policy'
import type { PaymentResolutionRepository } from './paymentResolutionRepository'
import type { RailAccountDirectory } from './railAccounts'
import type { ProposalRepository, StoredProposal } from './proposalRepository'
import type { ApproveProposalRequest, RejectProposalRequest } from './proposalReviewer'
import type { ResendPaymentCreator } from './resendPaymentCreator'

/** Which decision a reviewer is checked for. The author of a proposal may reject it but not approve it. */
const ApprovalCheckKind = {
  Approve: 'approve',
  Reject: 'reject',
} as const
type ApprovalCheckKind = (typeof ApprovalCheckKind)[keyof typeof ApprovalCheckKind]

/** Case statuses a decision on a proposal can lead to. */
type DecidedCaseStatus = Exclude<CaseStatus, typeof CaseStatus.Processing>

/** What `ProposalDecisions` is built from. All of it is bound to the same open database transaction. */
export interface ProposalDecisionDependencies {
  readonly trx: Transaction<DB>
  readonly cases: CaseRepository
  readonly proposals: ProposalRepository
  readonly audit: AuditLogWriter
  /** Bound to `trx`, so a posting commits or rolls back with the other writes. */
  readonly ledger: LedgerWriter
  readonly payments: PaymentResolutionRepository
  readonly resendPayments: ResendPaymentCreator
  readonly railAccounts: RailAccountDirectory
}

/** Who the audit log names when the gateway acts on its own. */
const INVALIDATION_ACTOR = 'gateway'

/** Tags of the variants in this file. */
const ProposalDecisionType = {
  OpenProposal: 'openProposal',
} as const

/** An open proposal, its case, and the proposal with real values. */
interface OpenProposal {
  readonly type: typeof ProposalDecisionType.OpenProposal
  readonly stored: StoredProposal
  readonly record: CaseRecord
  readonly real: Proposal
}

/** The result of a fix: where the case goes, and what moved. */
type Execution = Pick<ProposalExecuted, 'transactionId' | 'resentPaymentId'> & {
  readonly caseStatus: DecidedCaseStatus
}

/**
 * Approvals and rejections, inside the caller's database transaction. Every decision on a case runs under a lock
 * on the case row, so two reviewers deciding at once are handled one after the other.
 */
export class ProposalDecisions {
  constructor(private readonly _deps: ProposalDecisionDependencies) {}

  /** See `ProposalReviewer.approve`. */
  public async approve(request: ApproveProposalRequest): Promise<ApprovalOutcome> {
    const open = await this._loadOpen(request.proposalId)

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    const refusal = await this._refuse(open, request.approver, ApprovalCheckKind.Approve)

    if (refusal) return refusal

    const recorded = await this._deps.proposals.recordApproval({
      proposalId: open.stored.id,
      reviewer: request.approver.name,
      decision: ApprovalDecision.Approve,
    })

    if (!recorded) throw new ConflictError(`${request.approver.name} already decided on this proposal`)

    const approvals = await this._deps.proposals.countApprovals(open.stored.id)
    const approvalsRequired = this._approvalsRequired(open)

    if (approvals < approvalsRequired)
      return this._recordProgress(open, request.approver, { approvals, approvalsRequired })

    return this._execute(open, request.approver)
  }

  /** See `ProposalReviewer.preview`. */
  public async preview(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    const open = await this._loadOpen(proposalId)

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    const { evidence } = open.record
    const posting = planFixPosting(open.real.action, evidence, this._deps.railAccounts.forRail(evidence.payment.rail))

    return { type: ProposalOutcomeType.FixPreview, entries: posting?.entries ?? [] }
  }

  /** See `ProposalReviewer.reject`. */
  public async reject(request: RejectProposalRequest): Promise<RejectionOutcome> {
    if (request.note.trim() === '') throw new ValidationError('A rejection needs a note')

    const open = await this._loadOpen(request.proposalId)

    if (open.type === ProposalOutcomeType.ProposalInvalidated) return open

    const refusal = await this._refuse(open, request.reviewer, ApprovalCheckKind.Reject)

    if (refusal) return refusal

    const recorded = await this._deps.proposals.recordApproval({
      proposalId: open.stored.id,
      reviewer: request.reviewer.name,
      decision: ApprovalDecision.Reject,
      note: request.note,
    })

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

  private async _loadOpen(proposalId: ProposalId): Promise<OpenProposal | ProposalInvalidated> {
    // The first read finds the case id to lock. The second, under the lock, sees what a concurrent decision wrote. Do not merge them.
    const first = await this._deps.proposals.find(proposalId)

    if (first === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)
    await this._deps.proposals.lockCase(first.caseId)

    const stored = await this._deps.proposals.find(proposalId)
    const record = await this._deps.cases.findCase(first.caseId)

    if (stored === undefined || record === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)
    if (stored.status !== ProposalStatus.Open) throw new ConflictError(`The proposal is ${stored.status}`)
    if (record.status !== CaseStatus.NeedsReview) throw new ConflictError(`The case is ${record.status}`)

    const real = withRealValues(stored.proposal, stored.author.source, record.evidence)

    if (real.type === RealValuesType.DetokenizeFailure) return this._invalidate({ stored, record }, real.reason)

    return { type: ProposalDecisionType.OpenProposal, stored, record, real: real.proposal }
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
  private async _refuse(
    open: OpenProposal,
    reviewer: UserActor,
    kind: ApprovalCheckKind,
  ): Promise<ApprovalRefused | undefined> {
    const check = this._checkReviewer(open, reviewer)

    if (check.type === ApprovalCheckType.ApprovalAllowed) return undefined
    // The author may reject their own proposal: the rule is that nobody approves their own work.
    if (kind === ApprovalCheckKind.Reject && check.code === BlockCode.AuthorCannotApprove) return undefined

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: reviewer.name,
      event: GatewayEvent.ApprovalBlocked,
      action: open.real.action,
      decision: AuditDecision.Blocked,
      reason: check.reason,
    })

    return { type: ProposalOutcomeType.ApprovalRefused, code: check.code, reason: check.reason }
  }

  private _checkReviewer(open: OpenProposal, reviewer: UserActor): ApprovalCheck {
    return evaluateApproval({
      action: open.real.action,
      route: open.record.route,
      proposer: storedPolicyActor(open.stored.author, open.record.route),
      approver: reviewer,
    })
  }

  private _approvalsRequired(open: OpenProposal): number {
    const decision = evaluateProposal({
      proposal: open.real,
      evidence: open.record.evidence,
      proposer: storedPolicyActor(open.stored.author, open.record.route),
    })

    if (decision.type === PolicyDecisionType.PolicyBlocked)
      throw new ConflictError(`Policy no longer allows this proposal: ${decision.reason}`)

    return decision.approvalsRequired
  }

  private async _recordProgress(
    open: OpenProposal,
    approver: UserActor,
    progress: Pick<ApprovalRecorded, 'approvals' | 'approvalsRequired'>,
  ): Promise<ApprovalRecorded> {
    await this._moveCase(open.record, CaseStatus.NeedsReview)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: approver.name,
      event: GatewayEvent.ApprovalRecorded,
      action: open.real.action,
      decision: AuditDecision.Allowed,
      reason: `${progress.approvals} of ${progress.approvalsRequired} approvals`,
    })

    return {
      type: ProposalOutcomeType.ApprovalRecorded,
      approvals: progress.approvals,
      approvalsRequired: progress.approvalsRequired,
    }
  }

  private async _execute(open: OpenProposal, approver: UserActor): Promise<ProposalExecuted> {
    const execution = await this._carryOut(open)

    await this._finish(open, ProposalStatus.Approved, execution.caseStatus)

    await this._deps.audit.record({
      caseId: open.record.id,
      proposalId: open.stored.id,
      actor: approver.name,
      event: GatewayEvent.ProposalExecuted,
      action: open.real.action,
      decision: AuditDecision.Allowed,
      reason: 'Last required approval recorded, fix carried out',
      ...(execution.transactionId === undefined ? {} : { reference: execution.transactionId }),
    })

    return { type: ProposalOutcomeType.ProposalExecuted, action: open.real.action, ...execution }
  }

  private async _carryOut(open: OpenProposal): Promise<Execution> {
    const { action } = open.real

    switch (action) {
      case FixAction.ReturnToSender:
        return this._postFix(open, open.record.evidence.payment.id)
      case FixAction.ResendCorrected:
        return this._resend(open)
      case FixAction.RequestInfo:
        return { caseStatus: CaseStatus.AwaitingInfo }
      case FixAction.Escalate:
        throw new UnreachableError('An escalation needs no approval')
      default:
        return action satisfies never
    }
  }

  private async _resend(open: OpenProposal): Promise<Execution> {
    if (open.real.action !== FixAction.ResendCorrected) throw new UnreachableError('Not a resend proposal')

    const request = buildResendRequest(open.record.evidence, open.real, open.stored.id)
    const resentPaymentId = await this._deps.resendPayments.createResend(request, this._deps.trx)
    const posted = await this._postFix(open, resentPaymentId)

    return { ...posted, resentPaymentId }
  }

  /** Posts the fix's entries under the proposal's idempotency key and resolves the failed payment. */
  private async _postFix(open: OpenProposal, referencePaymentId: PaymentId): Promise<Execution> {
    const { evidence } = open.record
    const posting = planFixPosting(open.real.action, evidence, this._deps.railAccounts.forRail(evidence.payment.rail))

    if (posting === undefined) throw new UnreachableError('A fix that posts needs entries')

    const transaction = await this._deps.ledger.post({
      entries: posting.entries,
      idempotencyKey: LedgerKey.proposalPost(open.stored.id),
      reason: posting.reason,
      reference: { paymentId: referencePaymentId, caseId: open.record.id },
    })

    await this._deps.payments.resolve(evidence.payment.id)

    return { caseStatus: CaseStatus.Closed, transactionId: transaction.id }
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
