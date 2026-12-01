import { chainTransferOf, networksInRegistry } from './chainReader'
import { partySchema, RailName } from '../../../contract/rails/railTypes'
import { paymentIdSchema } from '../../../contract/ids/entityIds'
import { PaymentEventType } from '../../../contract/payments/payment'

import type { Database } from '../../db'
import type { PaymentId } from '../../../contract/ids/entityIds'
import type { StablecoinNetwork } from '../../../contract/rails/railTypes'
import type { AddressRegistry, ChainTransfer, ChainReader, RecordedTransfer } from './chainReader'

/**
 * `ChainReader` for the case processor, which has no chain: transfers come from the rail events of stablecoin
 * payments in `payments` and `payment_events`, addresses from the registry the composition root loads (the
 * stablecoin scenario's). Without a registry every address lookup finds no network.
 */
export class ChainTransferRepository implements ChainReader {
  constructor(
    private readonly _db: Database,
    private readonly _addresses: AddressRegistry = {},
  ) {}

  public async readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    return chainTransferOf(await this._findTransfer(paymentIdSchema.parse(paymentId)))
  }

  public networksOf(address: string): Promise<readonly StablecoinNetwork[]> {
    return Promise.resolve(networksInRegistry(this._addresses, address))
  }

  /** The recorded transfer of a stablecoin payment, or `undefined` when it is unknown or not on that rail. */
  private async _findTransfer(paymentId: PaymentId): Promise<RecordedTransfer | undefined> {
    const payment = await this._db
      .selectFrom('payments')
      .select(['creditor'])
      .where('id', '=', paymentId)
      .where('rail', '=', RailName.Stablecoin)
      .executeTakeFirst()

    if (payment === undefined) return undefined

    const events = await this._db
      .selectFrom('payment_events')
      .select(['type'])
      .where('payment_id', '=', paymentId)
      .where('type', 'in', [PaymentEventType.Accepted, PaymentEventType.Settled, PaymentEventType.Failed])
      .execute()

    return {
      network: partySchema.parse(payment.creditor).network ?? '',
      settled: events.some((event) => event.type === PaymentEventType.Settled),
      broadcast: events.length > 0,
    }
  }
}
