import { PaymentStatus } from '../../types/paymentStatus'

import type { Database } from '../../db'

/** Prefix of the idempotency key of every demo batch payment (`demo:<batchId>:<payment id>`). */
export const DEMO_KEY_PREFIX = 'demo:'

/** Counts the demo payments that may still become a case. */
export interface InFlightDemoPayments {
  /** Demo payments that are not final and have no case yet. */
  countInFlight(): Promise<number>
}

/** `InFlightDemoPayments` over the `payments` table. */
export class DemoPaymentRepository implements InFlightDemoPayments {
  constructor(private readonly _db: Database) {}

  /**
   * A demo payment is in flight while it is `created` or `submitted` (the rail has not answered), or `failed` or
   * `returned` and its case is not opened yet. Settled, rejected and resolved payments will not become cases.
   */
  public async countInFlight(): Promise<number> {
    const row = await this._db
      .selectFrom('payments')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('idempotency_key', 'like', `${DEMO_KEY_PREFIX}%`)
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
}
