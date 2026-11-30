import { sql } from 'kysely'
import { z } from 'zod'

import { assertTransition } from './caseTransitions'
import { ValidationError } from '../errors'
import { CaseRoute } from '../types/caseRoute'
import { CaseStatus } from '../types/caseStatus'
import { caseIdSchema, paymentIdSchema } from '../types/entityIds'
import { evidenceBundleSchema } from '../types/evidenceBundle'

import type { Selectable } from 'kysely'
import type { Database } from '../db'
import type { Cases } from '../db/schema'
import type { CaseId, PaymentId } from '../types/entityIds'
import type { RailName } from '../types/railName'
import type { CaseDraft } from './caseDraft'
import type { CaseRecord } from './caseRecord'
import type { ClaimedCase } from './caseRouter'

const caseStatusSchema = z.enum(CaseStatus)
const caseRouteSchema = z.enum(CaseRoute)

/** Who claims a case and for how long. */
export interface CaseClaim {
  readonly workerId: string
  readonly leaseMs: number
}

/** The case a case processor holds the lease of. */
export interface CaseLease {
  readonly caseId: CaseId
  readonly lockedBy: string
}

/** A conditional status change: it applies only while the case is still in `from` (and held by `lockedBy`). */
export interface CaseStatusChange {
  readonly caseId: CaseId
  readonly from: CaseStatus
  /** Never `processing`: a claim goes through `claimNext`. */
  readonly to: Exclude<CaseStatus, typeof CaseStatus.Processing>
  /** Required to leave `processing`: the case processor that holds the lease. */
  readonly lockedBy?: string
}

/** The most cases one list call returns, newest first: the demo queue is small and a page is enough. */
export const CASE_LIST_LIMIT = 200

/** Which cases a list returns. Every given field must match. */
export interface CaseListFilter {
  readonly status?: CaseStatus
  readonly rail?: RailName
  readonly route?: CaseRoute
  /** Leaves out the cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
}

/** The case queue in Postgres. Built on a transaction (`new CaseRepository(trx)`) it joins that transaction. */
export class CaseRepository {
  constructor(private readonly _db: Database) {}

  /**
   * Inserts the case of a payment. Another case for the same payment wins when it exists.
   * @returns the new case id, or `undefined` when the payment already has a case
   */
  public async insert(paymentId: PaymentId, draft: CaseDraft): Promise<CaseId | undefined> {
    const row = await this._db
      .insertInto('cases')
      .values({
        id: draft.evidence.caseId,
        payment_id: paymentId,
        status: draft.status,
        route: draft.evidence.route,
        evidence: z.encode(evidenceBundleSchema, draft.evidence),
      })
      .onConflict((oc) => oc.column('payment_id').doNothing())
      .returning('id')
      .executeTakeFirst()
    return row === undefined ? undefined : caseIdSchema.parse(row.id)
  }

  /** The case with this id, if there is one. */
  public async findCase(caseId: CaseId): Promise<CaseRecord | undefined> {
    const row = await this._db.selectFrom('cases').selectAll().where('id', '=', caseId).executeTakeFirst()
    return row === undefined ? undefined : toRecord(row)
  }

  /** The case of a payment, if there is one. */
  public async findByPaymentId(paymentId: PaymentId): Promise<CaseRecord | undefined> {
    const row = await this._db.selectFrom('cases').selectAll().where('payment_id', '=', paymentId).executeTakeFirst()
    return row === undefined ? undefined : toRecord(row)
  }

  /** The newest cases that match the filter, at most `CASE_LIST_LIMIT`. */
  public async listCases(filter: CaseListFilter): Promise<readonly CaseRecord[]> {
    let query = this._db.selectFrom('cases').innerJoin('payments', 'payments.id', 'cases.payment_id').selectAll('cases')
    if (filter.status !== undefined) query = query.where('cases.status', '=', filter.status)
    if (filter.route !== undefined) query = query.where('cases.route', '=', filter.route)
    if (filter.excludeRoute !== undefined) query = query.where('cases.route', '<>', filter.excludeRoute)
    if (filter.rail !== undefined) query = query.where('payments.rail', '=', filter.rail)
    const rows = await query.orderBy('cases.created_at', 'desc').orderBy('cases.id').limit(CASE_LIST_LIMIT).execute()
    return rows.map(toRecord)
  }

  /** How many cases are in each status, zero included. */
  public async countByStatus(filter: Pick<CaseListFilter, 'excludeRoute'> = {}): Promise<Record<CaseStatus, number>> {
    let query = this._db
      .selectFrom('cases')
      .select(['status'])
      .select((eb) => eb.fn.countAll<string>().as('total'))
    if (filter.excludeRoute !== undefined) query = query.where('route', '<>', filter.excludeRoute)
    const rows = await query.groupBy('status').execute()
    const counts: Record<CaseStatus, number> = {
      [CaseStatus.New]: 0,
      [CaseStatus.Processing]: 0,
      [CaseStatus.NeedsReview]: 0,
      [CaseStatus.AwaitingInfo]: 0,
      [CaseStatus.Escalated]: 0,
      [CaseStatus.Closed]: 0,
    }
    for (const row of rows) counts[caseStatusSchema.parse(row.status)] = Number(row.total)
    return counts
  }

  /** How many cases are on the route. */
  public async countByRoute(route: CaseRoute): Promise<number> {
    const row = await this._db
      .selectFrom('cases')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('route', '=', route)
      .executeTakeFirstOrThrow()
    return Number(row.total)
  }

  /**
   * Claims the oldest `new` case, or `processing` case whose lease expired, in one statement. Cases other
   * claimers hold a row lock on are skipped, so racing claimers never get the same case. Adds one attempt.
   * @returns the claimed case, or `undefined` when nothing can be claimed
   */
  public async claimNext(claim: CaseClaim): Promise<ClaimedCase | undefined> {
    const claimable = sql<boolean>`(status = ${CaseStatus.New} or (status = ${CaseStatus.Processing} and lock_expires_at < now()))`
    const row = await this._db
      .updateTable('cases')
      .set({
        status: CaseStatus.Processing,
        locked_by: claim.workerId,
        lock_expires_at: sql<Date>`now() + ${claim.leaseMs} * interval '1 millisecond'`,
        attempts: sql<number>`attempts + 1`,
        updated_at: sql<Date>`now()`,
      })
      .where('id', '=', (eb) =>
        eb
          .selectFrom('cases')
          .select('id')
          .where(claimable)
          .orderBy('created_at')
          .orderBy('id')
          .limit(1)
          .forUpdate()
          .skipLocked(),
      )
      .where(claimable)
      .returning(['id', 'locked_by', 'attempts', 'lock_expires_at'])
      .executeTakeFirst()
    if (row === undefined || row.locked_by === null || row.lock_expires_at === null) return undefined
    return {
      caseId: caseIdSchema.parse(row.id),
      lockedBy: row.locked_by,
      attempts: row.attempts,
      leaseExpiresAt: row.lock_expires_at,
    }
  }

  /**
   * Ends the lease of a claimed case now, so the next `claimNext` can take it over. Status and `attempts` stay.
   * @returns whether the case was still `processing` and held by `lease.lockedBy`
   */
  public async releaseCase(lease: CaseLease): Promise<boolean> {
    const result = await this._db
      .updateTable('cases')
      .set({ lock_expires_at: sql<Date>`now()`, updated_at: sql<Date>`now()` })
      .where('id', '=', lease.caseId)
      .where('status', '=', CaseStatus.Processing)
      .where('locked_by', '=', lease.lockedBy)
      .executeTakeFirst()
    return result.numUpdatedRows > 0n
  }

  /**
   * Changes the status when the case is still in `change.from` (and still held by `change.lockedBy`), and
   * releases the lease. A customer reply or a human proposal restarts the count of attempts. Of two writers that read the same status, one applies and the other gets `false`.
   * @returns whether the change applied; `false` means the case moved on or the lease was lost: stop without writing
   * @throws InvalidCaseTransitionError when the change is not in the transition table
   * @throws ValidationError when the case leaves `processing` without `lockedBy`, or another status has one
   */
  public async transition(change: CaseStatusChange): Promise<boolean> {
    assertTransition(change.from, change.to)
    checkLease(change)
    let query = this._db
      .updateTable('cases')
      .set({
        status: change.to,
        locked_by: null,
        lock_expires_at: null,
        updated_at: sql<Date>`now()`,
        ...(restartsAttempts(change) ? { attempts: 0 } : {}),
      })
      .where('id', '=', change.caseId)
      .where('status', '=', change.from)
    if (change.lockedBy !== undefined) query = query.where('locked_by', '=', change.lockedBy)
    const result = await query.executeTakeFirst()
    return result.numUpdatedRows > 0n
  }
}

function checkLease(change: CaseStatusChange): void {
  if (change.from === CaseStatus.Processing && change.lockedBy === undefined) {
    throw new ValidationError('Leaving processing needs the case processor that holds the lease')
  }
  if (change.from !== CaseStatus.Processing && change.lockedBy !== undefined) {
    throw new ValidationError('Only a processing case has a lease')
  }
}

/** `attempts` counts claims since the last human or customer step, so these two changes start it again. */
function restartsAttempts(change: CaseStatusChange): boolean {
  return (
    (change.from === CaseStatus.AwaitingInfo && change.to === CaseStatus.New) ||
    (change.from === CaseStatus.Escalated && change.to === CaseStatus.NeedsReview)
  )
}

function toRecord(row: Selectable<Cases>): CaseRecord {
  return {
    id: caseIdSchema.parse(row.id),
    paymentId: paymentIdSchema.parse(row.payment_id),
    status: caseStatusSchema.parse(row.status),
    route: caseRouteSchema.parse(row.route),
    evidence: evidenceBundleSchema.parse(row.evidence),
    attempts: row.attempts,
    ...(row.locked_by === null ? {} : { lockedBy: row.locked_by }),
    ...(row.lock_expires_at === null ? {} : { leaseExpiresAt: row.lock_expires_at }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
