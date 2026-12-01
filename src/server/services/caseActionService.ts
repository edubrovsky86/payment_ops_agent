import { ConflictError, ForbiddenError, NotFoundError, UnreachableError, ValidationError } from '../../errors'
import { ProposalStatus } from '../../../contract/gateway/proposalStatus'
import { canSeeRoute } from './caseVisibility'
import { PolicyActorType } from '../../gateway/policy/policyActor'
import { ProposalAuthorType } from '../../gateway/proposalAuthors'
import { SubmittedProposalType } from '../../gateway/proposalSubmitter'
import { ProposalOutcomeType } from '../../gateway/proposalOutcomes'

import type { UserActor } from '../../gateway/policy/policyActor'
import type { CaseStore } from '../../cases/caseStore'
import type { CaseViewReader } from '../../gateway/caseViewReader'
import type { CustomerReplyRecorder } from '../../cases/customerReplyRecorder'
import type { ProposalReviewer } from '../../gateway/proposalReviewer'
import type { ProposalSubmitter } from '../../gateway/proposalSubmitter'
import type { Logger } from '../../logger'
import type { CaseDetail } from '../../../contract/api/caseDetailApi'
import type { CaseId, PaymentId, ProposalId } from '../../../contract/ids/entityIds'
import type { Proposal } from '../../../contract/gateway/proposal'
import type { Session } from '../../../contract/auth/sessionApi'
import type { CaseReader } from './caseQueryService'
import type { CreatedPaymentSender } from './createdPaymentSender'

/** What reviewers do to a case. Each call returns the case as it stands afterwards. */
export interface CaseActions {
  /**
   * Records the reviewer's approval. The last required approval carries the fix out.
   * @throws NotFoundError when the case does not exist or the role may not see it
   * @throws ForbiddenError when policy does not let this reviewer approve
   * @throws ConflictError when the case has no open proposal, moved on, or the reviewer already decided
   */
  approve(caseId: CaseId, session: Session): Promise<CaseDetail>
  /** Rejects the open proposal with a note: the case is escalated. Errors as `approve`. */
  reject(caseId: CaseId, session: Session, note: string): Promise<CaseDetail>
  /**
   * Creates a `human` proposal: an edit of the open proposal, or the fix for an escalated case.
   * @throws ValidationError when the gateway blocks the proposal
   */
  submitProposal(caseId: CaseId, session: Session, proposal: Proposal): Promise<CaseDetail>
  /**
   * Records the customer's answer to a `request_info`.
   * @throws ConflictError when the case is not waiting for a reply
   */
  reply(caseId: CaseId, session: Session, text: string): Promise<CaseDetail>
}

/** What the case action service is built from. */
export interface CaseActionDependencies {
  readonly cases: CaseStore
  readonly views: CaseViewReader
  readonly reviewer: ProposalReviewer
  readonly submitter: ProposalSubmitter
  readonly replies: CustomerReplyRecorder
  readonly details: CaseReader
  readonly sender: CreatedPaymentSender
  readonly logger: Logger
}

/** `CaseActions` over the gateway. The reviewer is the signed-in user, identified by display name. */
export class CaseActionService implements CaseActions {
  constructor(private readonly _deps: CaseActionDependencies) {}

  public async approve(caseId: CaseId, session: Session): Promise<CaseDetail> {
    const proposalId = await this._openProposal(caseId, session)
    const outcome = await this._deps.reviewer.approve({ proposalId, approver: toActor(session) })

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

  public async reject(caseId: CaseId, session: Session, note: string): Promise<CaseDetail> {
    const proposalId = await this._openProposal(caseId, session)
    const outcome = await this._deps.reviewer.reject({ proposalId, reviewer: toActor(session), note })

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

  public async submitProposal(caseId: CaseId, session: Session, proposal: Proposal): Promise<CaseDetail> {
    await this._visibleCase(caseId, session)

    const outcome = await this._deps.submitter.submit({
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

  private async _openProposal(caseId: CaseId, session: Session): Promise<ProposalId> {
    await this._visibleCase(caseId, session)
    const latest = await this._deps.views.findLatestProposal(caseId)

    if (latest === undefined || latest.status !== ProposalStatus.Open) {
      throw new ConflictError('The case has no proposal waiting for a decision')
    }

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

function toActor(session: Session): UserActor {
  return { type: PolicyActorType.UserActor, name: session.displayName, role: session.role }
}
