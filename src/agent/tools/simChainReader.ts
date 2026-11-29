import { paymentIdSchema } from '../../types/entityIds'
import type { PaymentId } from '../../types/entityIds'
import type { OnChainTransfer } from '../../rails/stablecoin-sim'
import type { ChainReader, ChainTransfer } from './chainReader'

/** The one method of the stablecoin simulator the reader uses. */
export interface TransferSource {
  transferOf(paymentId: PaymentId): OnChainTransfer | undefined
}

/** `ChainReader` over the stablecoin simulator's read model. Raw on-chain amounts are not passed on. */
export class SimChainReader implements ChainReader {
  constructor(private readonly _source: TransferSource) {}

  public readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    return new Promise((resolve) => {
      const transfer = this._source.transferOf(paymentIdSchema.parse(paymentId))
      resolve(transfer && { network: transfer.network, confirmations: transfer.confirmations, final: transfer.final })
    })
  }
}
