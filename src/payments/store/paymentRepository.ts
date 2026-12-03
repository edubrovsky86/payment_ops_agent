import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'
import { z } from 'zod'

import { PaymentStatus } from '../../../contract/payments/payment'
import { CaseStatus } from '../../../contract/cases/caseEnums'
import { RailName } from '../../../contract/rails/railTypes'
import { partiesOf, toPartyColumns } from './paymentPartyColumns'
import { accountIdSchema, paymentIdSchema } from '../../../contract/ids/entityIds'
import { currencySchema } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { PaymentNotFoundError } from '../paymentErrors'
import { parseRailEvent, serializeRailEvent } from './railEventPayload'

import type { Selectable, Transaction } from 'kysely'
import type { DB, Payments } from '../../db/schema'
import type { Database } from '../../db/database'
import type { LedgerWriter } from '../../ledger/ledger'
import type { RailEvent } from '../../rails/railEvent'
import type { AccountId, PaymentId, RailEventId } from '../../../contract/ids/entityIds'
import type { MinorUnits } from '../../../contract/money/minorUnits'
import type { CreatePaymentRequest, PaymentRecord } from '../paymentRecord'
import type {
  MalformedInboundEvent,
  NewPaymentEvent,
  PaymentStore,
  PaymentTransaction,
  PendingEventsPage,
  PendingInboundEvent,
  StatusChange,
} from '../paymentStore'

const paymentStatusSchema = z.enum(PaymentStatus)
/** Advisory lock that serializes open-case budget checks. Any number no other lock uses (migrations use 7_420_001). */
const OPEN_CASE_BUDGET_LOCK_KEY = 7_420_002
const railNameSchema = z.enum(RailName)

function toRecord(row: Selectable<Payments>): PaymentRecord {
  return {
    id: paymentIdSchema.parse(row.id),
    idempotencyKey: row.idempotency_key,
    rail: railNameSchema.parse(row.rail),
    status: paymentStatusSchema.parse(row.status),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
    debitAccountId: accountIdSchema.parse(row.debit_account_id),
    ...partiesOf(row),
    remittanceText: row.remittance_text,
    ...(row.resends_payment_id === null ? {} : { resendsPaymentId: paymentIdSchema.parse(row.resends_payment_id) }),
    createdAt: row.created_at.toISOString(),
    ...(row.settled_at === null ? {} : { settledAt: row.settled_at.toISOString() }),
    ...(row.case_opened_at === null ? {} : { caseOpenedAt: row.case_opened_at.toISOString() }),
  }
}

function readPendingRows(
  rows: readonly { id: string; payload: unknown; attempts: number; received_at: Date }[],
): PendingEventsPage {
  const events: PendingInboundEvent[] = []
  const malformed: MalformedInboundEvent[] = []

  for (const row of rows) {
    try {
      events.push({ event: parseRailEvent(row.payload), attempts: row.attempts, receivedAt: row.received_at })
    } catch (err) {
      malformed.push({ id: row.id, error: err instanceof Error ? err.message : 'Unreadable payload' })
    }
  }

  return { events, malformed }
}

class PostgresPaymentTransaction implements PaymentTransaction {
  constructor(
    private readonly _trx: Transaction<DB>,
    public readonly ledger: LedgerWriter,
  ) {}

  public async insertPayment(request: CreatePaymentRequest): Promise<PaymentRecord | undefined> {
    const row = await this._trx
      .insertInto('payments')
      .values({
        id: randomUUID(),
        idempotency_key: request.idempotencyKey,
        rail: request.rail,
        status: PaymentStatus.Created,
        amount: request.amount,
        currency: request.currency,
        debit_account_id: request.debitAccountId,
        ...toPartyColumns(request.debtor, request.creditor),
        remittance_text: request.remittanceText,
        resends_payment_id: request.resendsPaymentId ?? null,
      })
      .onConflict((oc) => oc.column('idempotency_key').doNothing())
      .returningAll()
      .executeTakeFirst()
    return row ? toRecord(row) : undefined
  }

  public async findByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | undefined> {
    const row = await this._trx
      .selectFrom('payments')
      .selectAll()
      .where('idempotency_key', '=', idempotencyKey)
      .executeTakeFirst()
    return row ? toRecord(row) : undefined
  }

  public async lockPayment(paymentId: PaymentId): Promise<PaymentRecord> {
    const row = await this._trx
      .selectFrom('payments')
      .selectAll()
      .where('id', '=', paymentId)
      .forUpdate()
      .executeTakeFirst()

    if (!row) throw new PaymentNotFoundError(`Payment not found: ${paymentId}`)

    return toRecord(row)
  }

  public async lockedBalance(accountId: AccountId): Promise<MinorUnits> {
    // NO KEY UPDATE conflicts with itself but not with the KEY SHARE locks that foreign keys take on the account.
    await this._trx.selectFrom('accounts').select('id').where('id', '=', accountId).forNoKeyUpdate().execute()

    const row = await this._trx
      .selectFrom('ledger_entries')
      .select((eb) => eb.fn.sum<bigint>('amount').as('total'))
      .where('account_id', '=', accountId)
      .executeTakeFirstOrThrow()

    return toMinorUnits(BigInt(row.total ?? 0n))
  }

  public async lockAndCountOpenCases(): Promise<number> {
    await sql`SELECT pg_advisory_xact_lock(${OPEN_CASE_BUDGET_LOCK_KEY})`.execute(this._trx)

    // Read-only use of the cases table: the budget counts the case processor's queue, which only cases can tell.
    const cases = await this._trx
      .selectFrom('cases')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('status', 'in', [CaseStatus.New, CaseStatus.Processing])
      .executeTakeFirstOrThrow()

    const payments = await this._trx
      .selectFrom('payments')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) =>
        eb.or([
          eb('status', 'in', [PaymentStatus.Created, PaymentStatus.Submitted]),
          eb.and([
            eb('status', 'in', [PaymentStatus.Failed, PaymentStatus.Returned]),
            eb('case_opened_at', 'is', null),
          ]),
        ]),
      )
      .executeTakeFirstOrThrow()

    return Number(cases.total) + Number(payments.total)
  }

  public async claimInboundEvent(eventId: RailEventId): Promise<boolean> {
    const row = await this._trx
      .selectFrom('rail_event_inbox')
      .select(['applied_at', 'discarded_at'])
      .where('id', '=', eventId)
      .forUpdate()
      .executeTakeFirst()
    return row !== undefined && row.applied_at === null && row.discarded_at === null
  }

  public async markInboundEventApplied(eventId: RailEventId): Promise<void> {
    await this._trx
      .updateTable('rail_event_inbox')
      .set({ applied_at: sql`now()` })
      .where('id', '=', eventId)
      .execute()
  }

  public async updateStatus(change: StatusChange): Promise<void> {
    await this._trx
      .updateTable('payments')
      .set({ status: change.status, ...(change.settledAt ? { settled_at: change.settledAt } : {}) })
      .where('id', '=', change.paymentId)
      .execute()
  }

  public async recordEvent(event: NewPaymentEvent): Promise<boolean> {
    const row = await this._trx
      .insertInto('payment_events')
      .values({
        id: event.id,
        payment_id: event.paymentId,
        type: event.type,
        reason_code: event.reasonCode ?? null,
        occurred_at: event.occurredAt,
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .returning('id')
      .executeTakeFirst()
    return row !== undefined
  }
}

/** Postgres payment store. Each `transaction` binds the ledger to the same database transaction. */
export class PaymentRepository implements PaymentStore {
  constructor(
    private readonly _db: Database,
    private readonly _ledger: LedgerWriter,
  ) {}

  public async findPayment(paymentId: PaymentId): Promise<PaymentRecord | undefined> {
    const row = await this._db.selectFrom('payments').selectAll().where('id', '=', paymentId).executeTakeFirst()
    return row ? toRecord(row) : undefined
  }

  public async listCreatedBefore(cutoff: Date, limit: number): Promise<readonly PaymentRecord[]> {
    const rows = await this._db
      .selectFrom('payments')
      .selectAll()
      .where('status', '=', PaymentStatus.Created)
      .where('created_at', '<', cutoff)
      .orderBy('created_at')
      .limit(limit)
      .execute()
    return rows.map(toRecord)
  }

  public async listAwaitingCase(limit: number): Promise<readonly PaymentRecord[]> {
    const rows = await this._db
      .selectFrom('payments')
      .selectAll()
      .where('status', 'in', [PaymentStatus.Failed, PaymentStatus.Returned])
      .where('case_opened_at', 'is', null)
      .orderBy('created_at')
      .limit(limit)
      .execute()
    return rows.map(toRecord)
  }

  public async markCaseOpened(paymentId: PaymentId): Promise<void> {
    await this._db
      .updateTable('payments')
      .set({ case_opened_at: sql`now()` })
      .where('id', '=', paymentId)
      .where('case_opened_at', 'is', null)
      .execute()
  }

  public async saveInboundEvent(event: RailEvent): Promise<void> {
    await this._db
      .insertInto('rail_event_inbox')
      .values({ id: event.id, payment_id: event.paymentId, payload: serializeRailEvent(event) })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute()
  }

  public async listPendingEvents(receivedBefore: Date, limit: number): Promise<PendingEventsPage> {
    const heads = await this._db
      .selectFrom('rail_event_inbox')
      .select(['payment_id', 'attempts', 'seq'])
      .distinctOn('payment_id')
      .where('applied_at', 'is', null)
      .where('discarded_at', 'is', null)
      .where('received_at', '<', receivedBefore)
      .orderBy('payment_id')
      .orderBy('seq')
      .execute()

    const chosen = heads
      .sort((a, b) => a.attempts - b.attempts || Number(BigInt(a.seq) - BigInt(b.seq)))
      .slice(0, limit)
      .map((head) => head.payment_id)

    if (chosen.length === 0) return { events: [], malformed: [] }

    const rows = await this._db
      .selectFrom('rail_event_inbox')
      .select(['id', 'payload', 'attempts', 'received_at'])
      .where('payment_id', 'in', chosen)
      .where('applied_at', 'is', null)
      .where('discarded_at', 'is', null)
      .orderBy('seq')
      .execute()

    return readPendingRows(rows)
  }

  public async recordReplayFailure(eventId: string, error: string): Promise<number> {
    const row = await this._db
      .updateTable('rail_event_inbox')
      .set({ attempts: sql`attempts + 1`, last_error: error })
      .where('id', '=', eventId)
      .returning('attempts')
      .executeTakeFirstOrThrow()
    return row.attempts
  }

  public async discardInboundEvent(eventId: string, reason: string): Promise<void> {
    await this._db
      .updateTable('rail_event_inbox')
      .set({ discarded_at: sql`now()`, discard_reason: reason })
      .where('id', '=', eventId)
      .where('applied_at', 'is', null)
      .execute()
  }

  public transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    return this._db
      .transaction()
      .execute((trx) => work(new PostgresPaymentTransaction(trx, this._ledger.withTransaction(trx))))
  }
}
