import { PaymentStatus } from '../../../contract/payments/paymentStatus'

import type { Database } from '../../db'

/** What the open case budget needs to know about payments. */
export interface InFlightPayments {
  /** Payments that are not final and have no case yet. */
  countInFlight(): Promise<number>
  /** Whether a payment was already created under this idempotency key. */
  hasIdempotencyKey(idempotencyKey: string): Promise<boolean>
}

/** `InFlightPayments` over the `payments` table. */
export class InFlightPaymentRepository implements InFlightPayments {
  constructor(private readonly _db: Database) {}

  /**
   * A payment is in flight while it is `created` or `submitted` (the rail has not answered), or `failed` or
   * `returned` and its case is not opened yet. Settled, rejected and resolved payments will not become cases.
   */
  public async countInFlight(): Promise<number> {
    const row = await this._db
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

    return Number(row.total)
  }

  public async hasIdempotencyKey(idempotencyKey: string): Promise<boolean> {
    const row = await this._db
      .selectFrom('payments')
      .select('id')
      .where('idempotency_key', '=', idempotencyKey)
      .executeTakeFirst()

    return row !== undefined
  }
}
