import { GatewayEvent } from '../gatewayEvent.enums'
import { ConflictError, LeaseLostError, NotFoundError, ValidationError } from '../../../../contract/errors/app.errors'
import { OutdatedEditError } from '../openProposal.errors'
import { assertNever } from '../../../../contract/errors/assertNever'
import { AuditDecision, CaseStatus, FixAction } from '../../../../contract/cases/case.enums'
import { checkCaseTakesProposal, decideSubmission, SubmissionDecisionType } from './submissionDecision'
import { heldForSanctions } from '../policy/sanctionsHold'
import { authorNameOf, ProposalAuthorType } from '../proposalAuthors'

import type { AuditLogRepository, CaseRecord, CaseStatusChange, CaseRepository } from '../../../cases'
import type { PolicyAllowed } from '../../../../contract/gateway/policyDecision.types'
import type { SubmissionBlocked } from './submissionDecision'
import type { SubmitProposalRequest } from '../gateway.service'
import type { ProposalRepository } from '../proposal.repository'
import type { ProposalId } from '../../../../contract/ids/entityIds.types'

/** What the gateway did with a proposal. */
export type SubmittedProposal = ProposalStored | ProposalBlocked | CaseEscalatedByProposal

/** Tags of `SubmittedProposal`. */
export const SubmittedProposalType = {
  ProposalStored: 'proposalStored',
  ProposalBlocked: 'proposalBlocked',
  CaseEscalatedByProposal: 'caseEscalatedByProposal',
} as const

/** The proposal passed detokenizing, policy and the dry run, and is open for review. */
export interface ProposalStored {
  readonly type: typeof SubmittedProposalType.ProposalStored
  readonly proposalId: ProposalId
}

/** The proposal broke a policy or could not be detokenized. Nothing is stored for review, the block is audited. */
export interface ProposalBlocked {
  readonly type: typeof SubmittedProposalType.ProposalBlocked
  readonly reason: string
}

/** The proposal was `escalate`, so the case moved to `escalated` and no approval is needed. */
export interface CaseEscalatedByProposal {
  readonly type: typeof SubmittedProposalType.CaseEscalatedByProposal
  readonly reason: string
}

type OpenCaseStatus = typeof CaseStatus.NeedsReview | typeof CaseStatus.Escalated

/**
 * One submission, inside the caller's database transaction: lock, check, decide (`decideSubmission`), then store,
 * move the case and audit. Build it on a transaction, so a failure leaves nothing behind.
 */
export class ProposalSubmission {
  constructor(
    private readonly _cases: CaseRepository,
    private readonly _proposals: ProposalRepository,
    private readonly _audit: AuditLogRepository,
  ) {}

  /**
   * @param request - the proposal, its case and its author
   * @returns what the gateway did with the proposal
   * @throws NotFoundError when the case does not exist
   * @throws LeaseLostError when a rules or agent author's case processor no longer holds the lease
   * @throws ConflictError when the case is not in a status the author can propose from, or moved on meanwhile
   * @throws OutdatedEditError when a reviewer's edit replaces a proposal that is no longer the open one
   */
  public async run(request: SubmitProposalRequest): Promise<SubmittedProposal> {
    await this._proposals.lockCase(request.caseId)

    const record = await this._findCase(request)

    // The lease first: a case another processor took over and moved on is a lost lease, not a wrong status.
    await this._assertLease(request)
    checkCaseTakesProposal(request.author, record.status)
    await this._assertEditCurrent(request)

    const decision = decideSubmission(request.proposal, request.author, record.evidence)

    switch (decision.type) {
      case SubmissionDecisionType.SubmissionBlocked:
        return this._block(record, request, decision)
      case SubmissionDecisionType.SubmissionEscalated:
        return this._escalate(record, request, decision.reason)
      case SubmissionDecisionType.SubmissionAccepted:
        return this._store(record, request, decision.policy)
      default:
        return assertNever(decision)
    }
  }

  private async _findCase(request: SubmitProposalRequest): Promise<CaseRecord> {
    const record = await this._cases.findCase(request.caseId)

    if (record === undefined) throw new NotFoundError(`Case not found: ${request.caseId}`)

    return record
  }

  /** Rules and the agent write only while their lease is current: a stale case processor must change nothing. */
  private async _assertLease(request: SubmitProposalRequest): Promise<void> {
    if (request.author.type === ProposalAuthorType.HumanAuthor) return
    if (request.lockedBy === undefined) throw new ValidationError('A rules or agent proposal needs lockedBy')

    if (!(await this._proposals.holdsLease(request.caseId, request.lockedBy))) {
      throw new LeaseLostError('The case processor no longer holds the lease on this case')
    }
  }

  /** A reviewer's edit replaces the proposal they saw: if another is open by now, saving would overwrite it unseen. */
  private async _assertEditCurrent(request: SubmitProposalRequest): Promise<void> {
    if (request.author.type !== ProposalAuthorType.HumanAuthor) return
    if (request.replacesProposalId === undefined)
      throw new ValidationError('A reviewer proposal needs replacesProposalId')

    const open = (await this._proposals.openProposalId(request.caseId)) ?? null

    if (open !== request.replacesProposalId) throw new OutdatedEditError()
  }

  private async _block(
    record: CaseRecord,
    request: SubmitProposalRequest,
    blocked: SubmissionBlocked,
  ): Promise<ProposalBlocked> {
    await this._audit.record({
      caseId: record.id,
      actor: authorNameOf(request.author),
      event: GatewayEvent.ProposalBlocked,
      action: request.proposal.action,
      decision: AuditDecision.Blocked,
      reason: blocked.reason,
    })

    if (blocked.escalatesCase) await this._moveCase(record, CaseStatus.Escalated, request.lockedBy)
    if (blocked.holdsForCompliance) await this._holdForCompliance(record, blocked.escalatesCase)

    return { type: SubmittedProposalType.ProposalBlocked, reason: blocked.reason }
  }

  /**
   * A resend to a listed party leaves ops: any open proposal is superseded, the case is escalated (the hold) and
   * moved to the compliance route.
   */
  private async _holdForCompliance(record: CaseRecord, escalated: boolean): Promise<void> {
    await this._proposals.supersedeOpen(record.id)

    if (!escalated && record.status === CaseStatus.NeedsReview) {
      await this._moveCase(record, CaseStatus.Escalated, undefined)
    }

    await this._cases.reroute(record.id, heldForSanctions(record.evidence))
  }

  private async _escalate(
    record: CaseRecord,
    request: SubmitProposalRequest,
    reason: string,
  ): Promise<CaseEscalatedByProposal> {
    await this._audit.record({
      caseId: record.id,
      actor: authorNameOf(request.author),
      event: GatewayEvent.CaseEscalatedByProposal,
      action: FixAction.Escalate,
      decision: AuditDecision.Allowed,
      reason,
    })

    await this._moveCase(record, CaseStatus.Escalated, request.lockedBy)

    return { type: SubmittedProposalType.CaseEscalatedByProposal, reason }
  }

  private async _store(
    record: CaseRecord,
    request: SubmitProposalRequest,
    policy: PolicyAllowed,
  ): Promise<ProposalStored> {
    await this._proposals.supersedeOpen(record.id)

    const proposalId = await this._proposals.insertOpen(record.id, request.proposal, request.author)

    await this._moveCase(record, CaseStatus.NeedsReview, request.lockedBy)

    await this._audit.record({
      caseId: record.id,
      proposalId,
      actor: authorNameOf(request.author),
      event: GatewayEvent.ProposalSubmitted,
      action: request.proposal.action,
      decision: AuditDecision.Allowed,
      reason: `${policy.reason}. Approvals required: ${policy.approvalsRequired}`,
    })

    return { type: SubmittedProposalType.ProposalStored, proposalId }
  }

  private async _moveCase(record: CaseRecord, to: OpenCaseStatus, lockedBy: string | undefined): Promise<void> {
    const change: CaseStatusChange = {
      caseId: record.id,
      from: record.status,
      to,
      ...(record.status === CaseStatus.Processing && lockedBy !== undefined ? { lockedBy } : {}),
    }

    if (!(await this._cases.transition(change)))
      throw new ConflictError('The case moved on while the proposal was checked')
  }
}
