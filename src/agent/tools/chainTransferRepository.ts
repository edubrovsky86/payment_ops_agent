import { partySchema } from '../../../contract/rails/party'
import { PaymentEventType } from '../../../contract/payments/payment'
import { RailName } from '../../../contract/rails/railName'

import type { Database } from '../../db'
import type { PaymentId } from '../../../contract/ids/entityIds'

/** What the payment tables record of a stablecoin payment on the chain. */
export interface RecordedTransfer {
  /** The network the payment was sent on. */
  readonly network: string
  readonly settled: boolean
  /** The reason code of the rail's rejection, when it rejected the payment. */
  readonly rejectedWith: string | undefined
  /** Whether the rail accepted, settled or rejected the payment, which is when the transaction was broadcast. */
  readonly broadcast: boolean
}

/** Reads the rail events of stablecoin payments from `payments` and `payment_events`. */
export class ChainTransferRepository {
  constructor(private readonly _db: Database) {}

  /** The recorded transfer of a stablecoin payment, or `undefined` when it is unknown or not on that rail. */
  public async findTransfer(paymentId: PaymentId): Promise<RecordedTransfer | undefined> {
    const payment = await this._db
      .selectFrom('payments')
      .select(['creditor'])
      .where('id', '=', paymentId)
      .where('rail', '=', RailName.Stablecoin)
      .executeTakeFirst()

    if (payment === undefined) return undefined

    const events = await this._db
      .selectFrom('payment_events')
      .select(['type', 'reason_code'])
      .where('payment_id', '=', paymentId)
      .where('type', 'in', [PaymentEventType.Accepted, PaymentEventType.Settled, PaymentEventType.Failed])
      .execute()

    const rejected = events.find((event) => event.type === PaymentEventType.Failed)

    return {
      network: partySchema.parse(payment.creditor).network ?? '',
      settled: events.some((event) => event.type === PaymentEventType.Settled),
      rejectedWith: rejected?.reason_code ?? undefined,
      broadcast: events.length > 0,
    }
  }
}
