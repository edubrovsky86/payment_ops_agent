import {
  assertNever,
  ConflictError,
  LeaseLostError,
  NotFoundError,
  ValidationError,
} from '../../../contract/errors/appErrors'
import { AuditDecision, CaseStatus, FixAction } from '../../../contract/cases/caseEnums'
import { checkCaseTakesProposal, decideSubmission, heldForSanctions, GatewayDecisionType } from './gatewayDecisions'
import { authorNameOf, ProposalAuthorType } from '../proposalAuthors'
import { GatewayEvent, SubmittedProposalType } from '../proposalOutcomes'

import type { AuditLogRepository } from '../../cases/auditLogRepository'
import type { CaseRecord, CaseStatusChange } from '../../cases/caseStore'
import type { CaseRepository } from '../../cases/caseRepository'
import type { PolicyAllowed } from '../../../contract/gateway/policyDecision'
import type { SubmissionBlocked } from './gatewayDecisions'
import type { SubmitProposalRequest } from '../gatewayService'
import type { CaseEscalatedByProposal, ProposalBlocked, ProposalStored, SubmittedProposal } from '../proposalOutcomes'
import type { ProposalRepository } from './proposalRepository'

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
   */
  public async run(request: SubmitProposalRequest): Promise<SubmittedProposal> {
    await this._proposals.lockCase(request.caseId)

    const record = await this._findCase(request)

    // The lease first: a case another processor took over and moved on is a lost lease, not a wrong status.
    await this._assertLease(request)
    checkCaseTakesProposal(request.author, record.status)

    const decision = decideSubmission(request.proposal, request.author, record.evidence)

    switch (decision.type) {
      case GatewayDecisionType.SubmissionBlocked:
        return this._block(record, request, decision)
      case GatewayDecisionType.SubmissionEscalated:
        return this._escalate(record, request, decision.reason)
      case GatewayDecisionType.SubmissionAccepted:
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
