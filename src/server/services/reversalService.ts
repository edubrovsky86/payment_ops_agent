import { ConflictError, ForbiddenError, NotFoundError, UnreachableError } from '../../errors'
import { negateEntries } from '../../ledger/ledgerEntries'
import { PolicyActorType } from '../../gateway/policy'
import { REVERSAL_APPROVALS_REQUIRED, ReversalRefusalCode } from '../../gateway/reversalPolicy'
import { ReversalOutcomeType } from '../../gateway/reversalDesk'
import { hiddenRouteFor } from '../roleAccess'

import type { UserActor } from '../../gateway/policy'
import type { ReversalDesk, ReversalRefused } from '../../gateway/reversalDesk'
import type { ReversalRequestDetail, ReversalRequestRepository } from '../../gateway/reversalRequestRepository'
import type { LedgerReader } from '../../ledger/ledger'
import type { Session } from '../../../contract/auth/session'
import type { ReversalRequestId } from '../../../contract/ids/entityIds'
import type {
  ApproveReversalRequest,
  RejectReversalRequest,
  RequestReversalRequest,
  ReversalRequestView,
  ReversalRequestsResponse,
} from '../../../contract/api/reversalApi'

/** What the reversal service is built from. */
export interface ReversalServiceDependencies {
  readonly desk: ReversalDesk
  readonly requests: ReversalRequestRepository
  /** Names the accounts in the views. */
  readonly accounts: LedgerReader
}

/**
 * The reversal requests of the ledger page, over the gateway's `ReversalDesk`. The user is the signed-in reviewer;
 * the desk decides who may act, and a posting of a compliance case does not exist for `ops`. Each change returns the
 * request as it stands afterwards.
 */
export class ReversalService {
  constructor(private readonly _deps: ReversalServiceDependencies) {}

  /** The open requests this role may see, oldest first. */
  public async list(session: Session): Promise<ReversalRequestsResponse> {
    const excludeRoute = hiddenRouteFor(session.role)
    const details = await this._deps.requests.listOpen(excludeRoute === undefined ? {} : { excludeRoute })

    return { requests: await this._views(details) }
  }

  /**
   * Asks for a posted transaction to be reversed. A retry with the same idempotency key answers with the first request.
   * @throws NotFoundError when the transaction does not exist or the role may not see it
   * @throws ConflictError when the transaction may not be reversed (a reversal, already reversed, a request already
   *   open, a payment still in flight, a customer who no longer holds the money)
   */
  public async request(session: Session, input: RequestReversalRequest): Promise<ReversalRequestView> {
    const outcome = await this._deps.desk.request({
      transactionId: input.transactionId,
      requester: toActor(session),
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    })

    switch (outcome.type) {
      case ReversalOutcomeType.ReversalRequested:
        return this._view(outcome.requestId)
      case ReversalOutcomeType.ReversalRefused:
        throw toError(outcome)
      default:
        throw new UnreachableError(`Unhandled request outcome: ${JSON.stringify(outcome satisfies never)}`)
    }
  }

  /**
   * Approves a request. The second approval posts the reversal. A retry of an approval this reviewer already recorded
   * answers with the request as it stands.
   * @throws NotFoundError when the request does not exist or the role may not see its transaction
   * @throws ForbiddenError when the reviewer asked for the reversal
   * @throws ConflictError when the request is closed, the reviewer rejected it, or the reversal is no longer allowed
   */
  public async approve(
    requestId: ReversalRequestId,
    session: Session,
    input: Pick<ApproveReversalRequest, 'note'>,
  ): Promise<ReversalRequestView> {
    const outcome = await this._deps.desk.approve({
      requestId,
      reviewer: toActor(session),
      ...(input.note === undefined ? {} : { note: input.note }),
    })

    switch (outcome.type) {
      case ReversalOutcomeType.ReversalApprovalRecorded:
      case ReversalOutcomeType.ReversalPosted:
      case ReversalOutcomeType.ReversalDecisionReplayed:
        return this._view(requestId)
      case ReversalOutcomeType.ReversalRefused:
        throw toError(outcome)
      case ReversalOutcomeType.ReversalInvalidated:
        throw new ConflictError(`The reversal is no longer allowed and the request was closed: ${outcome.reason}`)
      default:
        throw new UnreachableError(`Unhandled approval outcome: ${JSON.stringify(outcome satisfies never)}`)
    }
  }

  /** Rejects a request with a note; nothing is posted. Errors as `approve`, except that the requester may reject. */
  public async reject(
    requestId: ReversalRequestId,
    session: Session,
    input: Pick<RejectReversalRequest, 'note'>,
  ): Promise<ReversalRequestView> {
    await this._deps.desk.reject({ requestId, reviewer: toActor(session), note: input.note })

    return this._view(requestId)
  }

  private async _view(requestId: ReversalRequestId): Promise<ReversalRequestView> {
    const detail = await this._deps.requests.findDetail(requestId)

    if (detail === undefined) throw new NotFoundError(`Reversal request not found: ${requestId}`)

    const [view] = await this._views([detail])

    return view as ReversalRequestView
  }

  private async _views(details: readonly ReversalRequestDetail[]): Promise<ReversalRequestView[]> {
    if (details.length === 0) return []

    const names = new Map((await this._deps.accounts.listAccounts()).map((account) => [account.id, account.name]))

    return details.map((detail) => ({
      id: detail.id,
      transactionId: detail.transactionId,
      transactionReason: detail.transactionReason,
      caseId: detail.caseId,
      requestedBy: detail.requestedBy,
      reason: detail.reason,
      status: detail.status,
      createdAt: detail.createdAt.toISOString(),
      entries: negateEntries(detail.entries).map((entry) => ({
        accountName: names.get(entry.accountId) ?? entry.accountId,
        amount: entry.amount,
        currency: entry.currency,
      })),
      approvalsRequired: REVERSAL_APPROVALS_REQUIRED,
      decisions: detail.decisions.map((decision) => ({
        reviewer: decision.reviewer,
        decision: decision.decision,
        note: decision.note,
        at: decision.at.toISOString(),
      })),
      reversalId: detail.reversalId,
    }))
  }
}

/** A requester approving their own request is a 403; every other refusal is about the transaction's state, a 409. */
function toError(refusal: ReversalRefused): Error {
  return refusal.code === ReversalRefusalCode.RequesterCannotApprove
    ? new ForbiddenError(refusal.reason)
    : new ConflictError(refusal.reason)
}

function toActor(session: Session): UserActor {
  return { type: PolicyActorType.UserActor, name: session.displayName, role: session.role }
}
