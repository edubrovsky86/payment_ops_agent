import { paymentIdSchema } from '../../../contract/ids/entityIds'
import type { PaymentId } from '../../../contract/ids/entityIds'
import type { OnChainTransfer } from '../../rails/stablecoin-sim/stablecoinSim'
import type { ChainReader, ChainTransfer } from './chainReader'

/** The one method of the stablecoin simulator the reader uses. */
export interface TransferSource {
  transferOf(paymentId: PaymentId): OnChainTransfer | undefined
}

/** `ChainReader` over the stablecoin simulator's read model. Raw on-chain amounts are not passed on. */
export class SimChainReader implements ChainReader {
  constructor(private readonly _source: TransferSource) {}

  // eslint-disable-next-line @typescript-eslint/require-await -- the simulator is synchronous, the port is not
  public async readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    const transfer = this._source.transferOf(paymentIdSchema.parse(paymentId))
    return transfer && { network: transfer.network, confirmations: transfer.confirmations, final: transfer.final }
  }
}
