import { randomUUID } from 'node:crypto'

import { paymentIdSchema } from '../../../contract/ids/entityIds'
import { PaymentStatus } from '../../../contract/payments/paymentStatus'

import type { Transaction } from 'kysely'
import type { DB } from '../../../src/db/schema'
import type { CreatePaymentRequest } from '../../../src/payments'
import type { PaymentId } from '../../../contract/ids/entityIds'
import type { ResendPaymentCreator } from '../../../src/gateway/resendPaymentCreator'

/** Stores the resent payment like the payments module will (status `created`, no posting), and can be told to fail. */
export class MockResendPaymentCreator implements ResendPaymentCreator {
  public readonly requests: CreatePaymentRequest[] = []
  public failWith: Error | undefined

  public async createResend(request: CreatePaymentRequest, trx: Transaction<DB>): Promise<PaymentId> {
    this.requests.push(request)

    const row = await trx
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

    if (this.failWith) throw this.failWith
    if (row) return paymentIdSchema.parse(row.id)

    const existing = await trx
      .selectFrom('payments')
      .select('id')
      .where('idempotency_key', '=', request.idempotencyKey)
      .executeTakeFirstOrThrow()

    return paymentIdSchema.parse(existing.id)
  }
}
