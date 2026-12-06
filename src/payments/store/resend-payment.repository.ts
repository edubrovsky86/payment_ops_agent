import { randomUUID } from 'node:crypto'

import { paymentIdSchema } from '../../../contract/ids/entity-ids.types'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { toPartyColumns } from './payment-party-columns'

import type { Transaction } from 'kysely'
import type { DB } from '../../db'
import type { PaymentId } from '../../../contract/ids/entity-ids.types'
import type { CreatePaymentRequest } from '../payment-record.types'

/**
 * Stores the payment of a `resend_corrected` fix, in the gateway's open transaction. The gateway calls it when
 * the last approval of a resend arrives. The payment is stored `created` and nothing is posted: the gateway posts
 * suspense to holds, and the caller sends the payment to its rail afterwards.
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
        ...toPartyColumns(request.debtor, request.creditor),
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
