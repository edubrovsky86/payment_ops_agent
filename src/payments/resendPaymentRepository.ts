import { randomUUID } from 'node:crypto'

import { paymentIdSchema } from '../../contract/ids/entityIds'
import { PaymentStatus } from '../../contract/payments/paymentStatus'

import type { Transaction } from 'kysely'
import type { DB } from '../db/schema'
import type { PaymentId } from '../../contract/ids/entityIds'
import type { CreatePaymentRequest } from './paymentRecord'

/**
 * Stores the payment of a `resend_corrected` fix, in the gateway's open transaction. It satisfies the gateway's
 * `ResendPaymentCreator` port (checked where the gateway is wired: this module cannot import the gateway).
 * The payment is stored `created` and nothing is posted: the gateway posts suspense to holds, and the caller
 * sends the payment to its rail afterwards.
 */
export class ResendPaymentRepository {
  /**
   * @param request - the corrected payment, with `resendsPaymentId` set
   * @param trx - the gateway's open transaction
   * @returns the new payment, or the one stored first under the same idempotency key
   */
  public async createResend(request: CreatePaymentRequest, trx: Transaction<DB>): Promise<PaymentId> {
    const inserted = await trx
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
      .returning('id')
      .executeTakeFirst()

    if (inserted !== undefined) return paymentIdSchema.parse(inserted.id)

    const existing = await trx
      .selectFrom('payments')
      .select('id')
      .where('idempotency_key', '=', request.idempotencyKey)
      .executeTakeFirstOrThrow()

    return paymentIdSchema.parse(existing.id)
  }
}
