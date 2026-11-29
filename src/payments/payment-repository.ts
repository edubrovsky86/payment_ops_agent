import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import { NotFoundError } from '../errors'
import { PaymentStatus, RailName } from '../types/constants'
import { partySchema } from '../types/evidence'
import { accountIdSchema, paymentIdSchema } from '../types/ids'
import { currencySchema, toMinorUnits } from '../types/money'

import type { Selectable, Transaction } from 'kysely'
import type { DB, Payments } from '../db/schema'
import type { Database } from '../db'
import type { LedgerWriter } from '../ledger/types'
import type { AccountId, PaymentId } from '../types/ids'
import type { MinorUnits } from '../types/money'
import type {
  CreatePaymentRequest,
  NewPaymentEvent,
  PaymentRecord,
  PaymentStore,
  PaymentTransaction,
  StatusChange,
} from './paymentStore'

const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)

/** Postgres payment store. Each `transaction` binds the ledger to the same database transaction. */
export class PaymentRepository implements PaymentStore {
  constructor(
    private readonly _db: Database,
    private readonly _ledger: LedgerWriter,
  ) {}

  public async listCreatedBefore(cutoff: Date): Promise<readonly PaymentRecord[]> {
    const rows = await this._db
      .selectFrom('payments')
      .selectAll()
      .where('status', '=', PaymentStatus.Created)
      .where('created_at', '<', cutoff)
      .orderBy('created_at')
      .execute()
    return rows.map(toRecord)
  }

  public async listAwaitingCase(): Promise<readonly PaymentRecord[]> {
    const rows = await this._db
      .selectFrom('payments')
      .selectAll()
      .where('status', 'in', [PaymentStatus.Failed, PaymentStatus.Returned])
      .orderBy('created_at')
      .execute()
    return rows.map(toRecord)
  }

  public transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    return this._db
      .transaction()
      .execute((trx) => work(new PostgresPaymentTransaction(trx, this._ledger.withTransaction(trx))))
  }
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
        debtor: request.debtor,
        creditor: request.creditor,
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
    if (!row) throw new NotFoundError(`Payment not found: ${paymentId}`)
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

function toRecord(row: Selectable<Payments>): PaymentRecord {
  return {
    id: paymentIdSchema.parse(row.id),
    idempotencyKey: row.idempotency_key,
    rail: railNameSchema.parse(row.rail),
    status: paymentStatusSchema.parse(row.status),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
    debitAccountId: accountIdSchema.parse(row.debit_account_id),
    debtor: partySchema.parse(row.debtor),
    creditor: partySchema.parse(row.creditor),
    remittanceText: row.remittance_text,
    ...(row.resends_payment_id === null ? {} : { resendsPaymentId: paymentIdSchema.parse(row.resends_payment_id) }),
    createdAt: row.created_at.toISOString(),
    ...(row.settled_at === null ? {} : { settledAt: row.settled_at.toISOString() }),
  }
}
