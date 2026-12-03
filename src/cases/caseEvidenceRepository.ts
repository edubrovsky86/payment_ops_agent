import { z } from 'zod'

import { ConflictError, NotFoundError } from '../../contract/errors/appErrors'
import { RailName } from '../../contract/rails/railTypes'
import { partiesOf } from '../payments/store/paymentPartyColumns'
import { PaymentEventType, PaymentStatus } from '../../contract/payments/payment'
import { reasonCodeSchema } from '../../contract/rails/reasonCodes'
import { accountIdSchema, paymentIdSchema, railEventIdSchema } from '../../contract/ids/entityIds'
import { currencySchema } from '../../contract/money/currency'
import { toMinorUnits } from '../../contract/money/minorUnits'

import type { SelectQueryBuilder, Selectable } from 'kysely'
import type { Database } from '../db/database'
import type { DB, PaymentEvents, Payments } from '../db/schema'
import type { CaseId, PaymentId } from '../../contract/ids/entityIds'
import type { Payment, PaymentEvent } from '../../contract/payments/payment'
import type { CaseSource } from './caseDraft'

/** The most recent payments of the account kept in the bundle: enough history to read, few enough to stay small. */
const PRIOR_PAYMENTS_LIMIT = 20

const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)
const paymentEventTypeSchema = z.enum(PaymentEventType)

/** A case was requested for a payment that has not failed and was not returned. */
export class CaseNotOpenableError extends ConflictError {
  constructor(paymentId: PaymentId, status: string) {
    super(`Payment ${paymentId} is ${status}: only a failed or returned payment gets a case`)
  }
}

function toPayment(row: Selectable<Payments>): Payment {
  return {
    id: paymentIdSchema.parse(row.id),
    rail: railNameSchema.parse(row.rail),
    status: paymentStatusSchema.parse(row.status),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
    ...partiesOf(row),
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

function newestFirst(a: Selectable<Payments>, b: Selectable<Payments>): number {
  return b.created_at.getTime() - a.created_at.getTime() || a.id.localeCompare(b.id)
}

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
      this._loadPriorPayments(row),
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

  /**
   * The most recent payments of the debited account, plus every settled payment of that account to the same
   * creditor account whatever its age, so a recent-only window cannot make a known beneficiary look new.
   */
  private async _loadPriorPayments(row: Selectable<Payments>): Promise<Selectable<Payments>[]> {
    const [recent, sameBeneficiary] = await Promise.all([
      this._earlierPaymentsOfAccount(row)
        .selectAll()
        .orderBy('created_at', 'desc')
        .orderBy('id')
        .limit(PRIOR_PAYMENTS_LIMIT)
        .execute(),
      this._earlierPaymentsOfAccount(row)
        .selectAll()
        .where('status', '=', PaymentStatus.Settled)
        .where('creditor_account', '=', row.creditor_account)
        .orderBy('created_at', 'desc')
        .orderBy('id')
        .execute(),
    ])

    const byId = new Map([...recent, ...sameBeneficiary].map((payment) => [payment.id, payment]))

    return [...byId.values()].sort(newestFirst)
  }

  /** The other payments of the same debited account, created no later than `row`. */
  private _earlierPaymentsOfAccount(row: Selectable<Payments>): SelectQueryBuilder<DB, 'payments', object> {
    return this._db
      .selectFrom('payments')
      .where('debit_account_id', '=', row.debit_account_id)
      .where('id', '<>', row.id)
      .where('created_at', '<=', row.created_at)
  }
}
