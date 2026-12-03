import { AuditLogRepository } from '../../cases/auditLogRepository'
import { ConflictError, NotFoundError, ValidationError } from '../../../contract/errors/appErrors'
import { LedgerKey } from '../../ledger/ledger'
import { AuditDecision } from '../../../contract/cases/caseEnums'
import { ApprovalDecision } from '../../../contract/gateway/proposal'
import { ReversalRequestStatus } from '../../../contract/ledger/ledgerEnums'
import {
  REVERSAL_APPROVALS_REQUIRED,
  mayHandleReversal,
  previousDecision,
  reversalRefusal,
  reversalReviewerRefusal,
} from './reversalPolicy'
import { ReversalRequestRepository } from './reversalRequestRepository'

import type { Transaction } from 'kysely'
import type { Database } from '../../db/database'
import type { DB } from '../../db/schema'
import type { LedgerWriter } from '../../ledger/ledger'
import type { ReversalRequestId, TransactionId } from '../../../contract/ids/entityIds'
import type { UserActor } from '../policy'
import type { ReversalRefusal, ReversalRefusalCode } from './reversalPolicy'
import type { NewReversalDecision, ReversalTarget, StoredReversalRequest } from './reversalRequestRepository'

/** The `event` values a reversal writes to the audit log. Stored values never change. */
export const ReversalEvent = {
  Requested: 'reversal_requested',
  RequestBlocked: 'reversal_request_blocked',
  ApprovalRecorded: 'reversal_approval_recorded',
  ApprovalBlocked: 'reversal_approval_blocked',
  Posted: 'reversal_posted',
  Rejected: 'reversal_rejected',
  Invalidated: 'reversal_invalidated',
} as const

/** Tags of the reversal outcomes. */
export const ReversalOutcomeType = {
  ReversalRequested: 'reversalRequested',
  ReversalRefused: 'reversalRefused',
  ReversalApprovalRecorded: 'reversalApprovalRecorded',
  ReversalPosted: 'reversalPosted',
  ReversalRejected: 'reversalRejected',
  ReversalInvalidated: 'reversalInvalidated',
  ReversalDecisionReplayed: 'reversalDecisionReplayed',
} as const

/** The request is open (or was already, for a replayed idempotency key). */
export interface ReversalRequested {
  readonly type: typeof ReversalOutcomeType.ReversalRequested
  readonly requestId: ReversalRequestId
}

/** The gateway refused the request or the decision. The refusal is audited and nothing else changed. */
export interface ReversalRefused {
  readonly type: typeof ReversalOutcomeType.ReversalRefused
  readonly code: ReversalRefusalCode
  readonly reason: string
}

/** The approval is stored and the request needs another one. */
export interface ReversalApprovalRecorded {
  readonly type: typeof ReversalOutcomeType.ReversalApprovalRecorded
  readonly requestId: ReversalRequestId
  readonly approvals: number
  readonly approvalsRequired: number
}

/** The last approval arrived and the reversal is posted. */
export interface ReversalPosted {
  readonly type: typeof ReversalOutcomeType.ReversalPosted
  readonly requestId: ReversalRequestId
  readonly reversalId: TransactionId
}

/** An approver rejected the request (or the requester withdrew it). */
export interface ReversalRejected {
  readonly type: typeof ReversalOutcomeType.ReversalRejected
  readonly requestId: ReversalRequestId
}

/**
 * On the last approval the reversal was no longer allowed (a customer spent the money meanwhile): the gateway closed
 * the request as rejected, audited why, and posted nothing.
 */
export interface ReversalInvalidated {
  readonly type: typeof ReversalOutcomeType.ReversalInvalidated
  readonly requestId: ReversalRequestId
  readonly reason: string
}

/** This reviewer already made this decision: a retry after a lost response. Nothing was written. */
export interface ReversalDecisionReplayed {
  readonly type: typeof ReversalOutcomeType.ReversalDecisionReplayed
  readonly requestId: ReversalRequestId
}

/** What came of a reversal request. */
export type ReversalRequestOutcome = ReversalRequested | ReversalRefused

/** What came of an approval. */
export type ReversalApprovalOutcome =
  ReversalApprovalRecorded | ReversalPosted | ReversalRefused | ReversalInvalidated | ReversalDecisionReplayed

/** What came of a rejection. */
export type ReversalRejectionOutcome = ReversalRejected | ReversalDecisionReplayed

/** A request to reverse a posted transaction. */
export interface RequestReversal {
  readonly transactionId: TransactionId
  readonly requester: UserActor
  /** Why the posting was a mistake. Required. */
  readonly reason: string
  /** A retry with the same key and content answers with the first request. */
  readonly idempotencyKey: string
}

/** An approver's decision on a request. */
export interface DecideReversal {
  readonly requestId: ReversalRequestId
  readonly reviewer: UserActor
  /** Optional on an approval, required on a rejection. */
  readonly note?: string
}

/** What the desk is built from. */
export interface ReversalDeskServiceDependencies {
  readonly db: Database
  readonly ledger: LedgerWriter
}

/** Who the audit log names when the gateway closes a request on its own. */
const GATEWAY_ACTOR = 'gateway'

/** Writes the audit entries of one transaction's reversal, on its case when it has one, so `ops` never sees those of a compliance case. */
function auditFor(
  trx: Transaction<DB>,
  target: ReversalTarget,
  transactionId: TransactionId,
): (entry: ReversalAuditEntry) => Promise<void> {
  const log = new AuditLogRepository(trx)

  return (entry) =>
    log.record({
      ...(target.caseId === undefined ? {} : { caseId: target.caseId }),
      ...entry,
      reference: entry.reference ?? transactionId,
    })
}

function refused(refusal: ReversalRefusal): ReversalRefused {
  return { type: ReversalOutcomeType.ReversalRefused, code: refusal.code, reason: refusal.reason }
}

/** The replay of this reviewer's earlier decision, or a conflict when they decided the other way. */
function replayOf(
  stored: StoredReversalRequest,
  reviewer: UserActor,
  decision: ApprovalDecision,
): ReversalDecisionReplayed | undefined {
  const previous = previousDecision(stored.decisions, reviewer.name)

  if (previous === undefined) return undefined
  if (previous !== decision) throw new ConflictError(`${reviewer.name} already decided on this reversal request`)

  return { type: ReversalOutcomeType.ReversalDecisionReplayed, requestId: stored.id }
}

function assertOpen(stored: StoredReversalRequest): void {
  if (stored.status !== ReversalRequestStatus.Open) {
    throw new ConflictError(`The reversal request is already ${stored.status}`)
  }
}

function decisionRow(
  stored: StoredReversalRequest,
  decision: DecideReversal,
  made: ApprovalDecision,
): NewReversalDecision {
  const note = decision.note?.trim() || undefined

  return {
    requestId: stored.id,
    reviewer: decision.reviewer.name,
    decision: made,
    ...(note === undefined ? {} : { note }),
  }
}

/** The audit reason of an approval, with the reviewer's note so the trail shows it. */
function withNote(reason: string, note: string | undefined): string {
  const trimmed = note?.trim()

  return trimmed ? `${reason}. Note: ${trimmed}` : reason
}

async function closeOrConflict(
  repository: ReversalRequestRepository,
  requestId: ReversalRequestId,
  closing: Parameters<ReversalRequestRepository['close']>[1],
): Promise<void> {
  if (!(await repository.close(requestId, closing)))
    throw new ConflictError('The reversal request was decided meanwhile')
}

/**
 * The operator reversal flow: a request, two approvals by other people, then the gateway posts the reversal with the
 * existing `LedgerWriter.reverse` under `reversal:<transaction id>`. Each call is one database transaction holding the
 * transaction's row lock, so the checks and the writes that depend on them (request, decision, status, posting, audit
 * entry) commit together and two concurrent calls are decided one after the other. The rules are the pure functions
 * in `reversalPolicy.ts`; this class reads and writes around them.
 */
export class ReversalDeskService {
  constructor(private readonly _deps: ReversalDeskServiceDependencies) {}

  /**
   * Opens a request to reverse a funding posting, or audits why the transaction may not be reversed.
   * @throws NotFoundError when the transaction does not exist or the requester's role may not see it
   * @throws ConflictError when the idempotency key was used for another request
   */
  public request(request: RequestReversal): Promise<ReversalRequestOutcome> {
    return this._deps.db.transaction().execute(async (trx) => {
      const repository = new ReversalRequestRepository(trx)
      const target = await this._lockTarget(repository, request.transactionId, request.requester)
      const replayed = await this._replay(repository, request)

      if (replayed !== undefined) return replayed

      const audit = auditFor(trx, target, request.transactionId)
      const refusal = reversalRefusal(await repository.facts(request.transactionId))

      if (refusal !== undefined) {
        await audit({
          actor: request.requester.name,
          event: ReversalEvent.RequestBlocked,
          decision: AuditDecision.Blocked,
          reason: refusal.reason,
        })
        return refused(refusal)
      }

      const requestId = await repository.insertOpen({
        idempotencyKey: request.idempotencyKey,
        transactionId: request.transactionId,
        requestedBy: request.requester.name,
        reason: request.reason,
      })

      if (requestId === undefined)
        throw new ConflictError('The idempotency key was used meanwhile; send the request again')

      await audit({
        actor: request.requester.name,
        event: ReversalEvent.Requested,
        decision: AuditDecision.Allowed,
        reason: request.reason,
      })

      return { type: ReversalOutcomeType.ReversalRequested, requestId }
    })
  }

  /**
   * Records an approval. The last one posts the reversal, closes the request and audits it, in one transaction. The
   * rules run again first: a reversal no longer allowed is closed as rejected and nothing is posted.
   * @throws NotFoundError when the request does not exist or the reviewer's role may not see its transaction
   * @throws ConflictError when the request is closed, or this reviewer already rejected it
   */
  public approve(decision: DecideReversal): Promise<ReversalApprovalOutcome> {
    return this._deps.db.transaction().execute(async (trx) => {
      const { repository, stored, target } = await this._lockRequest(trx, decision)
      const audit = auditFor(trx, target, stored.transactionId)
      const replayed = replayOf(stored, decision.reviewer, ApprovalDecision.Approve)

      if (replayed !== undefined) return replayed

      assertOpen(stored)

      const refusal = reversalReviewerRefusal(stored.requestedBy, decision.reviewer, ApprovalDecision.Approve)

      if (refusal !== undefined) {
        await audit({
          actor: decision.reviewer.name,
          event: ReversalEvent.ApprovalBlocked,
          decision: AuditDecision.Blocked,
          reason: refusal.reason,
        })
        return refused(refusal)
      }

      const approvals = stored.decisions.filter((made) => made.decision === ApprovalDecision.Approve).length + 1

      if (approvals < REVERSAL_APPROVALS_REQUIRED) {
        await repository.recordDecision(decisionRow(stored, decision, ApprovalDecision.Approve))
        await audit({
          actor: decision.reviewer.name,
          event: ReversalEvent.ApprovalRecorded,
          decision: AuditDecision.Allowed,
          reason: withNote(`${approvals} of ${REVERSAL_APPROVALS_REQUIRED} approvals`, decision.note),
        })

        return {
          type: ReversalOutcomeType.ReversalApprovalRecorded,
          requestId: stored.id,
          approvals,
          approvalsRequired: REVERSAL_APPROVALS_REQUIRED,
        }
      }

      // The last approval: balances may have changed since the request, so the rules run again before posting.
      const stale = reversalRefusal(await repository.facts(stored.transactionId, stored.id))

      if (stale !== undefined) {
        await closeOrConflict(repository, stored.id, { status: ReversalRequestStatus.Rejected })
        await audit({
          actor: GATEWAY_ACTOR,
          event: ReversalEvent.Invalidated,
          decision: AuditDecision.Blocked,
          reason: stale.reason,
        })

        return { type: ReversalOutcomeType.ReversalInvalidated, requestId: stored.id, reason: stale.reason }
      }

      await repository.recordDecision(decisionRow(stored, decision, ApprovalDecision.Approve))

      const reversal = await this._deps.ledger.withTransaction(trx).reverse({
        transactionId: stored.transactionId,
        idempotencyKey: LedgerKey.reversal(stored.transactionId),
      })

      await closeOrConflict(repository, stored.id, { status: ReversalRequestStatus.Posted, reversalId: reversal.id })
      await audit({
        actor: decision.reviewer.name,
        event: ReversalEvent.Posted,
        decision: AuditDecision.Allowed,
        reason: withNote(`Last required approval recorded, reversal ${reversal.id} posted`, decision.note),
        reference: reversal.id,
      })

      return { type: ReversalOutcomeType.ReversalPosted, requestId: stored.id, reversalId: reversal.id }
    })
  }

  /**
   * Rejects a request with a note; nothing is posted. The requester may withdraw their own request this way.
   * @throws NotFoundError when the request does not exist or the reviewer's role may not see its transaction
   * @throws ConflictError when the request is closed, or this reviewer already approved it
   */
  public reject(decision: DecideReversal & { readonly note: string }): Promise<ReversalRejectionOutcome> {
    if (decision.note.trim() === '') return Promise.reject(new ValidationError('A rejection needs a note'))

    return this._deps.db.transaction().execute(async (trx) => {
      const { repository, stored, target } = await this._lockRequest(trx, decision)
      const replayed = replayOf(stored, decision.reviewer, ApprovalDecision.Reject)

      if (replayed !== undefined) return replayed

      // No reviewer refusal: the requester may withdraw their own request, and the role was checked with the lock.
      assertOpen(stored)

      await repository.recordDecision(decisionRow(stored, decision, ApprovalDecision.Reject))
      await closeOrConflict(repository, stored.id, { status: ReversalRequestStatus.Rejected })
      await auditFor(
        trx,
        target,
        stored.transactionId,
      )({
        actor: decision.reviewer.name,
        event: ReversalEvent.Rejected,
        decision: AuditDecision.Allowed,
        reason: decision.note.trim(),
      })

      return { type: ReversalOutcomeType.ReversalRejected, requestId: stored.id }
    })
  }

  /** Locks the transaction and finds its case; a role that may not see the case gets a 404, as for the case. */
  private async _lockTarget(
    repository: ReversalRequestRepository,
    transactionId: TransactionId,
    actor: UserActor,
  ): Promise<ReversalTarget> {
    await repository.lockTransaction(transactionId)

    const target = await repository.target(transactionId)

    if (!mayHandleReversal(actor.role, target.route)) throw new NotFoundError(`Transaction not found: ${transactionId}`)

    return target
  }

  /** The request under the lock of its transaction, then its own row lock (always in that order). */
  private async _lockRequest(
    trx: Transaction<DB>,
    decision: DecideReversal,
  ): Promise<{ repository: ReversalRequestRepository; stored: StoredReversalRequest; target: ReversalTarget }> {
    const repository = new ReversalRequestRepository(trx)
    // The first read finds the transaction to lock; the second, under the locks, sees what a concurrent call wrote.
    const first = await repository.find(decision.requestId)

    if (first === undefined) throw new NotFoundError(`Reversal request not found: ${decision.requestId}`)

    const target = await this._lockTarget(repository, first.transactionId, decision.reviewer)
    const stored = await repository.lock(decision.requestId)

    return { repository, stored, target }
  }

  /** A retry of a request already stored under its idempotency key. */
  private async _replay(
    repository: ReversalRequestRepository,
    request: RequestReversal,
  ): Promise<ReversalRequested | undefined> {
    const existing = await repository.findByKey(request.idempotencyKey)

    if (existing === undefined) return undefined

    if (
      existing.transactionId !== request.transactionId ||
      existing.requestedBy !== request.requester.name ||
      existing.reason !== request.reason
    ) {
      throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)
    }

    return { type: ReversalOutcomeType.ReversalRequested, requestId: existing.id }
  }
}

/** One audit entry of a reversal. `reference` defaults to the transaction being reversed. */
interface ReversalAuditEntry {
  readonly actor: string
  readonly event: (typeof ReversalEvent)[keyof typeof ReversalEvent]
  readonly decision: AuditDecision
  readonly reason: string
  readonly reference?: string
}
