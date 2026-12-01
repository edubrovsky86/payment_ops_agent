import { ConflictError, ForbiddenError, NotFoundError, UnreachableError, ValidationError } from '../../errors'
import { ProposalStatus } from '../../../contract/gateway/proposal'
import { canSeeRoute } from '../roleAccess'
import { PolicyActorType } from '../../gateway/policy'
import { ProposalAuthorType } from '../../gateway/proposalAuthors'
import { ProposalChangedError } from '../../gateway/gatewayDecisions'
import { ProposalOutcomeType, SubmittedProposalType } from '../../gateway/proposalOutcomes'

import type { UserActor } from '../../gateway/policy'
import type { CaseStore } from '../../cases/caseStore'
import type { CaseViewReader } from './caseViewRepository'
import type { CustomerReplyRepository } from '../../cases/customerReplyRepository'
import type { Gateway } from '../../gateway/gatewayService'
import type { Logger } from '../../logger'
import type { CaseDetail } from '../../../contract/api/caseDetailApi'
import type { ApproveRequest, RejectRequest } from '../../../contract/api/caseActionApi'
import type { CaseId, PaymentId, ProposalId } from '../../../contract/ids/entityIds'
import type { Proposal } from '../../../contract/gateway/proposal'
import type { Session } from '../../../contract/auth/session'
import type { PaymentService } from '../../payments/paymentService'
import type { PaymentStore } from '../../payments/paymentStore'
import type { CaseQueryService } from './caseQueryService'

/** What the case action service is built from. */
export interface CaseActionDependencies {
  readonly cases: CaseStore
  readonly views: CaseViewReader
  readonly gateway: Gateway
  readonly replies: CustomerReplyRepository
  readonly details: CaseQueryService
  readonly sender: StoredPaymentSender
  readonly logger: Logger
}

/** A reviewer's approval: the proposal they saw, and an optional note. */
export type ApprovalInput = Pick<ApproveRequest, 'proposalId' | 'note'>

/** A reviewer's rejection: the proposal they saw, and why. */
export type RejectionInput = Pick<RejectRequest, 'proposalId' | 'note'>

/**
 * What reviewers do to a case, over the gateway. The reviewer is the signed-in user, identified by display name.
 * Each call returns the case as it stands afterwards.
 */
export class CaseActionService {
  constructor(private readonly _deps: CaseActionDependencies) {}

  /**
   * Records the reviewer's approval of the proposal they saw. The last required approval carries the fix out.
   * @throws NotFoundError when the case does not exist or the role may not see it
   * @throws ForbiddenError when policy does not let this reviewer approve
   * @throws ProposalChangedError when that proposal is no longer the case's open one (an edit superseded it, or it was decided)
   * @throws ConflictError when the case moved on, or the reviewer already decided
   */
  public async approve(caseId: CaseId, session: Session, decision: ApprovalInput): Promise<CaseDetail> {
    const proposalId = await this._shownProposal(caseId, session, decision.proposalId)

    const outcome = await this._deps.gateway.approve({
      proposalId,
      approver: toActor(session),
      ...(decision.note === undefined ? {} : { note: decision.note }),
    })

    switch (outcome.type) {
      case ProposalOutcomeType.ApprovalRecorded:
        break
      case ProposalOutcomeType.ProposalExecuted:
        if (outcome.resentPaymentId !== undefined) await this._sendResent(outcome.resentPaymentId)
        break
      case ProposalOutcomeType.ApprovalRefused:
        throw new ForbiddenError(outcome.reason)
      case ProposalOutcomeType.ProposalInvalidated:
        throw new ConflictError(outcome.reason)
      default:
        throw new UnreachableError(`Unhandled approval outcome: ${JSON.stringify(outcome satisfies never)}`)
    }

    return this._deps.details.detail(caseId, session)
  }

  /** Rejects the proposal the reviewer saw, with a note: the case is escalated. Errors as `approve`. */
  public async reject(caseId: CaseId, session: Session, decision: RejectionInput): Promise<CaseDetail> {
    const proposalId = await this._shownProposal(caseId, session, decision.proposalId)
    const outcome = await this._deps.gateway.reject({ proposalId, reviewer: toActor(session), note: decision.note })

    switch (outcome.type) {
      case ProposalOutcomeType.ProposalRejected:
        break
      case ProposalOutcomeType.ApprovalRefused:
        throw new ForbiddenError(outcome.reason)
      case ProposalOutcomeType.ProposalInvalidated:
        throw new ConflictError(outcome.reason)
      default:
        throw new UnreachableError(`Unhandled rejection outcome: ${JSON.stringify(outcome satisfies never)}`)
    }

    return this._deps.details.detail(caseId, session)
  }

  /**
   * Creates a `human` proposal: an edit of the open proposal, or the fix for an escalated case.
   * @throws ValidationError when the gateway blocks the proposal
   */
  public async submitProposal(caseId: CaseId, session: Session, proposal: Proposal): Promise<CaseDetail> {
    await this._visibleCase(caseId, session)

    const outcome = await this._deps.gateway.submit({
      caseId,
      proposal,
      author: { type: ProposalAuthorType.HumanAuthor, displayName: session.displayName, role: session.role },
    })

    switch (outcome.type) {
      case SubmittedProposalType.ProposalStored:
        break
      case SubmittedProposalType.ProposalBlocked:
        throw new ValidationError(outcome.reason)
      case SubmittedProposalType.CaseEscalatedByProposal:
        throw new ValidationError(`A reviewer cannot escalate: ${outcome.reason}`)
      default:
        throw new UnreachableError(`Unhandled submission: ${JSON.stringify(outcome satisfies never)}`)
    }

    return this._deps.details.detail(caseId, session)
  }

  /**
   * Records the customer's answer to a `request_info`.
   * @throws ConflictError when the case is not waiting for a reply
   */
  public async reply(caseId: CaseId, session: Session, text: string): Promise<CaseDetail> {
    await this._visibleCase(caseId, session)
    await this._deps.replies.recordReply(caseId, { text, enteredBy: session.displayName })

    return this._deps.details.detail(caseId, session)
  }

  private async _visibleCase(caseId: CaseId, session: Session): Promise<void> {
    const record = await this._deps.cases.findCase(caseId)

    if (record === undefined || !canSeeRoute(session.role, record.route)) {
      throw new NotFoundError(`Case not found: ${caseId}`)
    }
  }

  /**
   * Checks that the proposal the reviewer saw is this case's latest. A newer one means an edit superseded it; one
   * from another case is refused the same way. Whether it is still open is the gateway's check, under the case lock.
   */
  private async _shownProposal(caseId: CaseId, session: Session, proposalId: ProposalId): Promise<ProposalId> {
    await this._visibleCase(caseId, session)
    const latest = await this._deps.views.findLatestProposal(caseId)

    if (latest === undefined) throw new ConflictError('The case has no proposal waiting for a decision')
    if (latest.id !== proposalId) throw new ProposalChangedError(ProposalStatus.Superseded)

    return latest.id
  }

  /** The fix is already posted: a rail that cannot be reached now is retried by the payment recovery. */
  private async _sendResent(paymentId: PaymentId): Promise<void> {
    try {
      await this._deps.sender.sendCreated(paymentId)
    } catch (err) {
      this._deps.logger.warn({ err, paymentId }, 'Could not send the resent payment, recovery will retry')
    }
  }
}

/** Sends a stored payment that is still `created` to its rail: the corrected payment of an approved resend. */
export class StoredPaymentSender {
  constructor(
    private readonly _store: PaymentStore,
    private readonly _payments: PaymentService,
  ) {}

  /** Does nothing when the payment is gone. A rail that does not answer leaves the payment `created` for recovery. */
  public async sendCreated(paymentId: PaymentId): Promise<void> {
    const payment = await this._store.findPayment(paymentId)

    if (payment !== undefined) await this._payments.submitCreated(payment)
  }
}

function toActor(session: Session): UserActor {
  return { type: PolicyActorType.UserActor, name: session.displayName, role: session.role }
}
