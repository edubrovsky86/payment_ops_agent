import { sql } from 'kysely'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { parseRailEvent, serializeRailEvent } from './rail-event-payload'
import { toRecord } from './payment-row'
import { PostgresPaymentTransaction } from './postgres-payment-transaction'

import type { Database } from '../../db'
import type { LedgerWriter } from '../../ledger'
import type { RailEvent } from '../../rails'
import type { PaymentId } from '../../../contract/ids/entity-ids.types'
import type { PaymentRecord } from '../payment-record.types'
import type {
  MalformedInboundEvent,
  PaymentStore,
  PaymentTransaction,
  PendingEventsPage,
  PendingInboundEvent,
} from '../payment-store.types'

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
