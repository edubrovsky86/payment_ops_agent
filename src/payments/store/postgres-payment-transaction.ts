import { randomUUID } from 'node:crypto'
import { sql } from 'kysely'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { toPartyColumns } from './payment-party-columns'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { PaymentNotFoundError } from '../payment.errors'
import { toRecord } from './payment-row'

import type { Transaction } from 'kysely'
import type { DB } from '../../db'
import type { LedgerWriter } from '../../ledger'
import type { AccountId, PaymentId, RailEventId } from '../../../contract/ids/entity-ids.types'
import type { MinorUnits } from '../../../contract/money/minor-units'
import type { CreatePaymentRequest, PaymentRecord } from '../payment-record.types'
import type { NewPaymentEvent, PaymentTransaction, StatusChange } from '../payment-store.types'

/** Advisory lock that serializes open-case budget checks. Any number no other lock uses (migrations use 7_420_001). */
const OPEN_CASE_BUDGET_LOCK_KEY = 7_420_002

/** One payment-store transaction: payment writes and ledger postings commit together. */
export class PostgresPaymentTransaction implements PaymentTransaction {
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
