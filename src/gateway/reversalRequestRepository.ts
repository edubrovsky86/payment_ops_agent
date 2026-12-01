import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'
import { z } from 'zod'

import { NotFoundError } from '../errors'
import { ApprovalDecision } from '../../contract/gateway/proposal'
import { CaseRoute } from '../../contract/cases/caseEnums'
import { AccountKind, LedgerReason, ReversalRequestStatus } from '../../contract/ledger/ledgerEnums'
import {
  accountIdSchema,
  caseIdSchema,
  reversalRequestIdSchema,
  transactionIdSchema,
} from '../../contract/ids/entityIds'
import { currencySchema } from '../../contract/money/currency'
import { toMinorUnits } from '../../contract/money/minorUnits'
import { PaymentStatus } from '../../contract/payments/payment'
import { RailName } from '../../contract/rails/railTypes'

import type { Selectable } from 'kysely'
import type { Database } from '../db'
import type { ReversalRequests } from '../db/schema'
import type { LedgerEntry } from '../ledger/ledger'
import type { AccountId, CaseId, ReversalRequestId, TransactionId } from '../../contract/ids/entityIds'
import type { ReversalAccount, ReversalFacts } from './reversalPolicy'

const approvalDecisionSchema = z.enum(ApprovalDecision)
const caseRouteSchema = z.enum(CaseRoute)
const accountKindSchema = z.enum(AccountKind)
const ledgerReasonSchema = z.enum(LedgerReason)
const reversalStatusSchema = z.enum(ReversalRequestStatus)
const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)

/** A request to reverse a posted transaction, with its decisions in the order they were made. */
export interface StoredReversalRequest {
  readonly id: ReversalRequestId
  readonly idempotencyKey: string
  readonly transactionId: TransactionId
  readonly requestedBy: string
  readonly reason: string
  readonly status: ReversalRequestStatus
  readonly reversalId: TransactionId | null
  readonly createdAt: Date
  readonly decisions: readonly StoredReversalDecision[]
}

/** One approver's decision on a request. */
export interface StoredReversalDecision {
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note: string | null
  readonly at: Date
}

/** A request with what an approver needs to judge it: the transaction it would reverse. */
export interface ReversalRequestDetail extends StoredReversalRequest {
  readonly transactionReason: LedgerReason
  readonly caseId: CaseId | null
  /** The entries of the transaction to reverse, as posted. */
  readonly entries: readonly LedgerEntry[]
}

/** The case a transaction belongs to, through its own `case_id` or its payment's case. */
export interface ReversalTarget {
  readonly caseId?: CaseId
  /** `compliance` when any case the posting belongs to is on that route. */
  readonly route?: CaseRoute
}

/** A new request, before it has an id. */
export interface NewReversalRequest {
  readonly idempotencyKey: string
  readonly transactionId: TransactionId
  readonly requestedBy: string
  readonly reason: string
}

/** A decision to store. */
export interface NewReversalDecision {
  readonly requestId: ReversalRequestId
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note?: string
}

/**
 * Reversal requests and their decisions in Postgres, plus the reads the gateway decides on. Built on a transaction
 * (`new ReversalRequestRepository(trx)`) it joins it; the `lock*` methods only make sense there.
 */
export class ReversalRequestRepository {
  constructor(private readonly _db: Database) {}

  /**
   * Locks a ledger transaction row until the database transaction ends, so every request and decision on its
   * reversal runs one at a time. Always taken before the request row, so the two locks never deadlock.
   * @throws NotFoundError when the transaction does not exist
   */
  public async lockTransaction(transactionId: TransactionId): Promise<void> {
    const row = await this._db
      .selectFrom('ledger_transactions')
      .select('id')
      .where('id', '=', transactionId)
      .forUpdate()
      .executeTakeFirst()

    if (row === undefined) throw new NotFoundError(`Transaction not found: ${transactionId}`)
  }

  /** The case the transaction belongs to, for who may see it and where its audit entries go. */
  public async target(transactionId: TransactionId): Promise<ReversalTarget> {
    const rows = await this._db
      .selectFrom('ledger_transactions as t')
      .innerJoin('cases as c', (join) =>
        join.on((eb) => eb.or([eb('c.id', '=', eb.ref('t.case_id')), eb('c.payment_id', '=', eb.ref('t.payment_id'))])),
      )
      .select(['c.id', 'c.route', sql<boolean>`c.id = t.case_id`.as('own')])
      .where('t.id', '=', transactionId)
      .execute()

    const [first] = [...rows].sort((left, right) => Number(right.own) - Number(left.own))

    if (first === undefined) return {}

    const routes = rows.map((row) => caseRouteSchema.parse(row.route))

    return {
      caseId: caseIdSchema.parse(first.id),
      route: routes.includes(CaseRoute.Compliance) ? CaseRoute.Compliance : caseRouteSchema.parse(first.route),
    }
  }

  /**
   * What the gateway decides a reversal on. Locks the transaction's accounts (as payment creation locks the paying
   * account), so the balances it returns hold until the reversal is posted. Call it after `lockTransaction`.
   * @param transactionId - the transaction to reverse
   * @param exceptRequestId - the request being decided, which does not count as another open request
   */
  public async facts(transactionId: TransactionId, exceptRequestId?: ReversalRequestId): Promise<ReversalFacts> {
    const transaction = await this._db
      .selectFrom('ledger_transactions')
      .select(['reason', 'payment_id'])
      .where('id', '=', transactionId)
      .executeTakeFirstOrThrow()

    const entries = await this._entries(transactionId)
    const reversal = await this._db
      .selectFrom('ledger_transactions')
      .select('id')
      .where('reverses_id', '=', transactionId)
      .executeTakeFirst()

    let openRequests = this._db
      .selectFrom('reversal_requests')
      .select('id')
      .where('transaction_id', '=', transactionId)
      .where('status', '=', ReversalRequestStatus.Open)

    if (exceptRequestId !== undefined) openRequests = openRequests.where('id', '<>', exceptRequestId)

    return {
      reason: ledgerReasonSchema.parse(transaction.reason),
      entries,
      reversedBy: reversal === undefined ? null : transactionIdSchema.parse(reversal.id),
      otherOpenRequest: (await openRequests.executeTakeFirst()) !== undefined,
      payment: transaction.payment_id === null ? null : await this._payment(transaction.payment_id),
      accounts: await this._lockedAccounts(entries.map((entry) => entry.accountId)),
    }
  }

  /** The request stored under an idempotency key, if any. */
  public async findByKey(idempotencyKey: string): Promise<StoredReversalRequest | undefined> {
    const row = await this._db
      .selectFrom('reversal_requests')
      .selectAll()
      .where('idempotency_key', '=', idempotencyKey)
      .executeTakeFirst()

    return row === undefined ? undefined : this._withDecisions(row)
  }

  /** The request with this id, if any. */
  public async find(requestId: ReversalRequestId): Promise<StoredReversalRequest | undefined> {
    const row = await this._db
      .selectFrom('reversal_requests')
      .selectAll()
      .where('id', '=', requestId)
      .executeTakeFirst()

    return row === undefined ? undefined : this._withDecisions(row)
  }

  /**
   * Locks the request row and reads it under the lock, so the decisions it returns are every decision made so far.
   * @throws NotFoundError when the request does not exist
   */
  public async lock(requestId: ReversalRequestId): Promise<StoredReversalRequest> {
    const row = await this._db
      .selectFrom('reversal_requests')
      .selectAll()
      .where('id', '=', requestId)
      .forUpdate()
      .executeTakeFirst()

    if (row === undefined) throw new NotFoundError(`Reversal request not found: ${requestId}`)

    return this._withDecisions(row)
  }

  /**
   * Stores an open request.
   * @returns its id, or `undefined` when a request with the same idempotency key exists
   */
  public async insertOpen(request: NewReversalRequest): Promise<ReversalRequestId | undefined> {
    const row = await this._db
      .insertInto('reversal_requests')
      .values({
        id: randomUUID(),
        idempotency_key: request.idempotencyKey,
        transaction_id: request.transactionId,
        requested_by: request.requestedBy,
        reason: request.reason,
        status: ReversalRequestStatus.Open,
      })
      .onConflict((oc) => oc.column('idempotency_key').doNothing())
      .returning('id')
      .executeTakeFirst()

    return row === undefined ? undefined : reversalRequestIdSchema.parse(row.id)
  }

  /** Records a decision. The database refuses a second one by the same reviewer and an approval by the requester. */
  public async recordDecision(decision: NewReversalDecision): Promise<void> {
    await this._db
      .insertInto('reversal_approvals')
      .values({
        id: randomUUID(),
        request_id: decision.requestId,
        reviewer: decision.reviewer,
        decision: decision.decision,
        note: decision.note ?? null,
      })
      .execute()
  }

  /**
   * Closes an open request: `posted` with its reversal, or `rejected`.
   * @returns whether it was still open
   */
  public async close(
    requestId: ReversalRequestId,
    closing:
      | { readonly status: typeof ReversalRequestStatus.Posted; readonly reversalId: TransactionId }
      | { readonly status: typeof ReversalRequestStatus.Rejected },
  ): Promise<boolean> {
    const result = await this._db
      .updateTable('reversal_requests')
      .set({
        status: closing.status,
        reversal_id: closing.status === ReversalRequestStatus.Posted ? closing.reversalId : null,
        decided_at: sql<Date>`now()`,
      })
      .where('id', '=', requestId)
      .where('status', '=', ReversalRequestStatus.Open)
      .executeTakeFirst()

    return result.numUpdatedRows > 0n
  }

  /**
   * The open requests, oldest first.
   * @param filter - `excludeRoute` leaves out the requests whose transaction belongs to a case on that route, as the
   *   ledger explorer does
   */
  public async listOpen(filter: { readonly excludeRoute?: CaseRoute }): Promise<readonly ReversalRequestDetail[]> {
    let query = this._db
      .selectFrom('reversal_requests')
      .innerJoin('ledger_transactions', 'ledger_transactions.id', 'reversal_requests.transaction_id')
      .selectAll('reversal_requests')
      .where('reversal_requests.status', '=', ReversalRequestStatus.Open)

    const hiddenRoute = filter.excludeRoute

    if (hiddenRoute !== undefined) {
      query = query.where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('cases')
              .select('cases.id')
              .where('cases.route', '=', hiddenRoute)
              .where((inner) =>
                inner.or([
                  inner('cases.id', '=', inner.ref('ledger_transactions.case_id')),
                  inner('cases.payment_id', '=', inner.ref('ledger_transactions.payment_id')),
                ]),
              ),
          ),
        ),
      )
    }

    const rows = await query.orderBy('reversal_requests.seq').execute()

    return Promise.all(rows.map((row) => this._detail(row)))
  }

  /** The request with what it would reverse, if it exists. */
  public async findDetail(requestId: ReversalRequestId): Promise<ReversalRequestDetail | undefined> {
    const row = await this._db
      .selectFrom('reversal_requests')
      .selectAll()
      .where('id', '=', requestId)
      .executeTakeFirst()

    return row === undefined ? undefined : this._detail(row)
  }

  private async _detail(row: Selectable<ReversalRequests>): Promise<ReversalRequestDetail> {
    const transaction = await this._db
      .selectFrom('ledger_transactions')
      .select(['reason', 'case_id'])
      .where('id', '=', row.transaction_id)
      .executeTakeFirstOrThrow()

    return {
      ...(await this._withDecisions(row)),
      transactionReason: ledgerReasonSchema.parse(transaction.reason),
      caseId: transaction.case_id === null ? null : caseIdSchema.parse(transaction.case_id),
      entries: await this._entries(transactionIdSchema.parse(row.transaction_id)),
    }
  }

  private async _withDecisions(row: Selectable<ReversalRequests>): Promise<StoredReversalRequest> {
    const decisions = await this._db
      .selectFrom('reversal_approvals')
      .select(['reviewer', 'decision', 'note', 'created_at'])
      .where('request_id', '=', row.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute()

    return {
      id: reversalRequestIdSchema.parse(row.id),
      idempotencyKey: row.idempotency_key,
      transactionId: transactionIdSchema.parse(row.transaction_id),
      requestedBy: row.requested_by,
      reason: row.reason,
      status: reversalStatusSchema.parse(row.status),
      reversalId: row.reversal_id === null ? null : transactionIdSchema.parse(row.reversal_id),
      createdAt: row.created_at,
      decisions: decisions.map((decision) => ({
        reviewer: decision.reviewer,
        decision: approvalDecisionSchema.parse(decision.decision),
        note: decision.note,
        at: decision.created_at,
      })),
    }
  }

  private async _entries(transactionId: TransactionId): Promise<LedgerEntry[]> {
    const rows = await this._db
      .selectFrom('ledger_entries')
      .select(['account_id', 'amount', 'currency'])
      .where('transaction_id', '=', transactionId)
      .orderBy('id')
      .execute()

    return rows.map((row) => ({
      accountId: accountIdSchema.parse(row.account_id),
      amount: toMinorUnits(BigInt(row.amount)),
      currency: currencySchema.parse(row.currency),
    }))
  }

  private async _payment(paymentId: string): Promise<ReversalFacts['payment']> {
    const row = await this._db
      .selectFrom('payments')
      .select(['status', 'rail'])
      .where('id', '=', paymentId)
      .executeTakeFirstOrThrow()

    return { status: paymentStatusSchema.parse(row.status), rail: railNameSchema.parse(row.rail) }
  }

  /** Locks the accounts in id order (so two lockers never deadlock), then sums each one's entries. */
  private async _lockedAccounts(accountIds: readonly AccountId[]): Promise<Map<AccountId, ReversalAccount>> {
    const ids = [...new Set(accountIds)].sort()

    // NO KEY UPDATE, as payment creation takes it: it conflicts with itself, not with the foreign keys' KEY SHARE locks.
    const accounts = await this._db
      .selectFrom('accounts')
      .select(['id', 'kind'])
      .where('id', 'in', ids)
      .orderBy('id')
      .forNoKeyUpdate()
      .execute()

    const balances = await this._db
      .selectFrom('ledger_entries')
      .select((eb) => ['account_id', eb.fn.sum<bigint>('amount').as('total')])
      .where('account_id', 'in', ids)
      .groupBy('account_id')
      .execute()

    const totals = new Map(balances.map((row) => [row.account_id, BigInt(row.total)]))

    return new Map(
      accounts.map((account) => [
        accountIdSchema.parse(account.id),
        { kind: accountKindSchema.parse(account.kind), balance: toMinorUnits(totals.get(account.id) ?? 0n) },
      ]),
    )
  }
}
