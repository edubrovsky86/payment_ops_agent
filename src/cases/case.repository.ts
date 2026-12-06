import { sql } from 'kysely'
import { z } from 'zod'

import { assertLease, assertTransition, restartsAttempts } from './caseTransitions'
import { CaseRoute, CaseStatus } from '../../contract/cases/case.enums'
import { caseIdSchema, paymentIdSchema } from '../../contract/ids/entityIds.types'
import { evidenceBundleSchema } from '../../contract/cases/evidenceBundle.types'
import { CaseListSort } from '../../contract/api/caseListApi.types'

import type { Expression, ExpressionBuilder, Selectable, SqlBool } from 'kysely'
import type { Database, Cases, DB } from '../db'
import type { CaseId, PaymentId } from '../../contract/ids/entityIds.types'
import type { CaseDraft } from './caseDraft'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle.types'
import type { ClaimedCase } from './caseRouter.types'
import type {
  CaseClaim,
  CaseLease,
  CaseListFilter,
  CaseListWindow,
  CaseRecord,
  CaseStatusChange,
  CaseStore,
} from './caseStore.types'

const caseStatusSchema = z.enum(CaseStatus)
const caseRouteSchema = z.enum(CaseRoute)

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

/** The conditions of a case list filter, over cases joined with their payments. Every given field must match. */
function filterConditions(eb: ExpressionBuilder<DB, 'cases'>, filter: CaseListFilter): Expression<SqlBool>[] {
  const conditions: Expression<SqlBool>[] = []

  if (filter.status !== undefined) conditions.push(eb('cases.status', '=', filter.status))
  if (filter.route !== undefined) conditions.push(eb('cases.route', '=', filter.route))
  if (filter.excludeRoute !== undefined) conditions.push(eb('cases.route', '<>', filter.excludeRoute))
  // A subquery, not a join: only the rail filter needs the payment, and a join made every page sort all cases.
  if (filter.rail !== undefined) {
    const rail = filter.rail

    conditions.push(
      eb.exists(
        eb
          .selectFrom('payments')
          .select('payments.id')
          .whereRef('payments.id', '=', 'cases.payment_id')
          .where('payments.rail', '=', rail),
      ),
    )
  }

  return conditions
}

/** The case queue in Postgres. Built on a transaction (`new CaseRepository(trx)`) it joins that transaction. */
export class CaseRepository implements CaseStore {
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

  /** One page of the cases that match the filter, oldest or newest first (ties by id, so pages never overlap). */
  public async listCases(filter: CaseListFilter, window: CaseListWindow): Promise<readonly CaseRecord[]> {
    const direction = window.sort === CaseListSort.Oldest ? 'asc' : 'desc'
    const rows = await this._db
      .selectFrom('cases')
      .selectAll('cases')
      .where((eb) => eb.and(filterConditions(eb, filter)))
      .orderBy('cases.created_at', direction)
      .orderBy('cases.id', direction)
      .limit(window.limit)
      .offset(window.offset)
      .execute()

    return rows.map(toRecord)
  }

  /** How many cases match the filter. */
  public async countCases(filter: CaseListFilter): Promise<number> {
    const row = await this._db
      .selectFrom('cases')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) => eb.and(filterConditions(eb, filter)))
      .executeTakeFirstOrThrow()

    return Number(row.total)
  }

  /** How many cases are in each status, zero included, among the cases the other filters allow. */
  public async countByStatus(filter: Omit<CaseListFilter, 'status'> = {}): Promise<Record<CaseStatus, number>> {
    const rows = await this._db
      .selectFrom('cases')
      .select(['cases.status'])
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) => eb.and(filterConditions(eb, filter)))
      .groupBy('cases.status')
      .execute()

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
   * Moves a case to the route its evidence names and stores that evidence. Only the gateway calls it, under its lock on
   * the case row, to hold a case for compliance; the status is changed separately through `transition`.
   * @param caseId - the case
   * @param evidence - the evidence with the new route
   */
  public async reroute(caseId: CaseId, evidence: EvidenceBundle): Promise<void> {
    await this._db
      .updateTable('cases')
      .set({
        route: evidence.route,
        evidence: z.encode(evidenceBundleSchema, evidence),
        updated_at: sql<Date>`now()`,
      })
      .where('id', '=', caseId)
      .executeTakeFirstOrThrow()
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
    assertLease(change)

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
