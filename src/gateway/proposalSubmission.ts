import { ConflictError, NotFoundError, ValidationError } from '../errors'
import { AuditDecision } from '../../contract/cases/auditDecision'
import { CaseStatus } from '../../contract/cases/caseStatus'
import { FixAction } from '../../contract/cases/fixAction'
import { evaluateProposal } from './policy'
import { GatewayEvent } from './gatewayAuditEvents'
import { authorNameOf, policyActorOf, sourceOf, ProposalAuthorType } from './proposalAuthors'
import { withRealValues, RealValuesType } from './proposalDetokenization'
import { SubmittedProposalType } from './proposalSubmitter'
import { PolicyDecisionType } from '../../contract/gateway/policyDecision'

import type { ProposalBlocked, SubmitProposalRequest, SubmittedProposal } from './proposalSubmitter'
import type { AuditLogWriter } from '../cases/auditLogWriter'
import type { CaseRecord } from '../cases/caseRecord'
import type { CaseRepository } from '../cases/caseRepository'
import type { CaseStatusChange } from '../cases/caseStatusChange'
import type { Proposal } from '../../contract/gateway/proposal'
import type { PolicyAllowed } from './policy'
import type { ProposalRepository } from './proposalRepository'

type OpenCaseStatus = typeof CaseStatus.NeedsReview | typeof CaseStatus.Escalated

/** Case statuses a human proposal can start from. Rules and the agent work on a `processing` case. */
const HUMAN_PROPOSAL_STATUSES: readonly CaseStatus[] = [CaseStatus.NeedsReview, CaseStatus.Escalated]

/**
 * One submission, inside the caller's database transaction: detokenize, policy, store, move the case, audit.
 * Build it on a transaction, so a failure leaves nothing behind.
 */
export class ProposalSubmission {
  constructor(
    private readonly _cases: CaseRepository,
    private readonly _proposals: ProposalRepository,
    private readonly _audit: AuditLogWriter,
  ) {}

  /**
   * @param request - the proposal, its case and its author
   * @returns what the gateway did with the proposal
   * @throws NotFoundError when the case does not exist
   * @throws ConflictError when the case is not in a status the author can propose from, or moved on meanwhile
   */
  public async run(request: SubmitProposalRequest): Promise<SubmittedProposal> {
    const { caseId, proposal, author } = request

    await this._proposals.lockCase(caseId)

    const record = await this._loadCase(request)

    await this._assertLease(request)

    const real = withRealValues(proposal, sourceOf(author), record.evidence)

    if (real.type === RealValuesType.DetokenizeFailure) return this._block(record, request, real.reason)

    const decision = evaluateProposal({
      proposal: real.proposal,
      evidence: record.evidence,
      proposer: policyActorOf(author),
    })

    if (decision.type === PolicyDecisionType.PolicyBlocked) return this._block(record, request, decision.reason)
    if (real.proposal.action === FixAction.Escalate) return this._escalate(record, request, real.proposal)

    return this._store(record, request, decision)
  }

  private async _loadCase(request: SubmitProposalRequest): Promise<CaseRecord> {
    const record = await this._cases.findCase(request.caseId)

    if (record === undefined) throw new NotFoundError(`Case not found: ${request.caseId}`)

    const allowed =
      request.author.type === ProposalAuthorType.HumanAuthor
        ? HUMAN_PROPOSAL_STATUSES.includes(record.status)
        : record.status === CaseStatus.Processing

    if (!allowed)
      throw new ConflictError(`A ${record.status} case does not take a proposal from ${authorNameOf(request.author)}`)

    return record
  }

  /** Rules and the agent write only while their lease is current: a stale case processor must change nothing. */
  private async _assertLease(request: SubmitProposalRequest): Promise<void> {
    if (request.author.type === ProposalAuthorType.HumanAuthor) return
    if (request.lockedBy === undefined) throw new ValidationError('A rules or agent proposal needs lockedBy')

    if (!(await this._proposals.holdsLease(request.caseId, request.lockedBy))) {
      throw new ConflictError('The case processor no longer holds the lease on this case')
    }
  }

  private async _block(record: CaseRecord, request: SubmitProposalRequest, reason: string): Promise<ProposalBlocked> {
    await this._audit.record({
      caseId: record.id,
      actor: authorNameOf(request.author),
      event: GatewayEvent.ProposalBlocked,
      action: request.proposal.action,
      decision: AuditDecision.Blocked,
      reason,
    })

    if (request.author.type !== ProposalAuthorType.HumanAuthor)
      await this._moveCase(record, CaseStatus.Escalated, request.lockedBy)

    return { type: SubmittedProposalType.ProposalBlocked, reason }
  }

  private async _escalate(
    record: CaseRecord,
    request: SubmitProposalRequest,
    proposal: Extract<Proposal, { action: typeof FixAction.Escalate }>,
  ): Promise<SubmittedProposal> {
    const reason = proposal.params.reason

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
    decision: PolicyAllowed,
  ): Promise<SubmittedProposal> {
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
      reason: `${decision.reason}. Approvals required: ${decision.approvalsRequired}`,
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
