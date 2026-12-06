import { sql } from 'kysely'
import { z } from 'zod'

import { nextStatus, PaymentTrigger } from '../../payments'
import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment.types'
import { NotFoundError } from '../../../contract/errors/app.errors'
import { RailName } from '../../../contract/rails/rail-types'

import type { Database } from '../../db'
import type { PaymentId } from '../../../contract/ids/entity-ids.types'

const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)

/** Marks the payment of a closed case `resolved`. Built on a transaction it joins it. */
export class PaymentResolutionRepository {
  constructor(private readonly _db: Database) {}

  /**
   * Moves a `failed` or `returned` payment to `resolved` and records the event, once.
   * @param paymentId - the payment of the case
   * @throws NotFoundError when the payment does not exist
   * @throws InvalidPaymentTransitionError when the payment is not `failed` or `returned`
   */
  public async resolve(paymentId: PaymentId): Promise<void> {
    const row = await this._db
      .selectFrom('payments')
      .select(['status', 'rail'])
      .where('id', '=', paymentId)
      .forUpdate()
      .executeTakeFirst()

    if (!row) throw new NotFoundError(`Payment not found: ${paymentId}`)

    const status = nextStatus(
      paymentStatusSchema.parse(row.status),
      PaymentTrigger.Resolve,
      railNameSchema.parse(row.rail),
    )

    await this._db.updateTable('payments').set({ status }).where('id', '=', paymentId).execute()

    await this._db
      .insertInto('payment_events')
      .values({
        id: `${paymentId}:${PaymentEventType.Resolved}`,
        payment_id: paymentId,
        type: PaymentEventType.Resolved,
        occurred_at: sql<Date>`now()`,
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute()
  }
}
