import { z } from 'zod'

import { NotFoundError } from '../errors'
import { CaseNotOpenableError } from './caseNotOpenableError'
import { partySchema, PaymentEventType } from '../types/payment'
import { PaymentStatus } from '../types/paymentStatus'
import { RailName } from '../types/railName'
import { reasonCodeSchema } from '../rails/reasonCodes'
import { accountIdSchema, paymentIdSchema, railEventIdSchema } from '../types/entityIds'
import { currencySchema, toMinorUnits } from '../types/money'

import type { Selectable } from 'kysely'
import type { Database } from '../db'
import type { PaymentEvents, Payments } from '../db/schema'
import type { CaseId, PaymentId } from '../types/entityIds'
import type { Payment, PaymentEvent } from '../types/payment'
import type { CaseSource } from './caseDraft'

/** More history than a reviewer or the agent reads, and few enough to keep the bundle small. */
const PRIOR_PAYMENTS_LIMIT = 20

const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)
const paymentEventTypeSchema = z.enum(PaymentEventType)

/** Reads what the payments tables know about a payment, for its evidence bundle. */
export class CaseEvidenceRepository {
  constructor(private readonly _db: Database) {}

  /**
   * Loads the payment, its events, the debited account and the earlier payments of that account.
   * @param paymentId - the failed or returned payment
   * @param caseId - the id the case will get
   * @throws NotFoundError when the payment does not exist
   * @throws CaseNotOpenableError when the payment has not failed or been returned
   */
  public async load(paymentId: PaymentId, caseId: CaseId): Promise<CaseSource> {
    const row = await this._db.selectFrom('payments').selectAll().where('id', '=', paymentId).executeTakeFirst()
    if (row === undefined) throw new NotFoundError(`Payment not found: ${paymentId}`)
    if (row.status !== PaymentStatus.Failed && row.status !== PaymentStatus.Returned) {
      throw new CaseNotOpenableError(paymentId, row.status)
    }
    const [events, account, prior] = await Promise.all([
      this._db.selectFrom('payment_events').selectAll().where('payment_id', '=', paymentId).orderBy('seq').execute(),
      this._db
        .selectFrom('accounts')
        .select(['id', 'name', 'currency'])
        .where('id', '=', row.debit_account_id)
        .executeTakeFirstOrThrow(),
      this._db
        .selectFrom('payments')
        .selectAll()
        .where('debit_account_id', '=', row.debit_account_id)
        .where('id', '<>', paymentId)
        .where('created_at', '<=', row.created_at)
        .orderBy('created_at', 'desc')
        .limit(PRIOR_PAYMENTS_LIMIT)
        .execute(),
    ])
    return {
      caseId,
      payment: toPayment(row),
      events: events.map(toEvent),
      debtorAccount: {
        accountId: accountIdSchema.parse(account.id),
        holderName: account.name,
        currency: currencySchema.parse(account.currency),
      },
      priorPayments: prior.map(toPayment),
    }
  }
}

function toPayment(row: Selectable<Payments>): Payment {
  return {
    id: paymentIdSchema.parse(row.id),
    rail: railNameSchema.parse(row.rail),
    status: paymentStatusSchema.parse(row.status),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
    debtor: partySchema.parse(row.debtor),
    creditor: partySchema.parse(row.creditor),
    remittanceText: row.remittance_text,
    ...(row.resends_payment_id === null ? {} : { resendsPaymentId: paymentIdSchema.parse(row.resends_payment_id) }),
    createdAt: row.created_at.toISOString(),
    ...(row.settled_at === null ? {} : { settledAt: row.settled_at.toISOString() }),
  }
}

function toEvent(row: Selectable<PaymentEvents>): PaymentEvent {
  return {
    id: railEventIdSchema.parse(row.id),
    type: paymentEventTypeSchema.parse(row.type),
    ...(row.reason_code === null ? {} : { reasonCode: reasonCodeSchema.parse(row.reason_code) }),
    occurredAt: row.occurred_at.toISOString(),
  }
}
