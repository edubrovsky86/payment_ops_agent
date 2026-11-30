import { paymentIdSchema } from '../../../contract/ids/entityIds'
import {
  REJECTION_AFTER_CONFIRMATIONS,
  STABLECOIN_CONFIRMATIONS,
} from '../../rails/stablecoin-sim/stablecoinConfirmations'
import { StablecoinReasonCode } from '../../../contract/rails/stablecoinReasonCode'

import type { ChainReader, ChainTransfer } from './chainReader'
import type { ChainTransferRepository } from './chainTransferRepository'

/**
 * `ChainReader` over the payment tables, for a process that has no simulator (the case processor). The rail
 * events say how far the transfer got: settled means final, a rejection stops before finality at the
 * confirmations that reason code implies, and an accepted payment is in progress. The network is the one the
 * payment was sent on, which is what the simulated chain reports too. A payment with no rail event was never
 * broadcast.
 */
export class DbChainReader implements ChainReader {
  constructor(private readonly _transfers: Pick<ChainTransferRepository, 'findTransfer'>) {}

  public async readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    const transfer = await this._transfers.findTransfer(paymentIdSchema.parse(paymentId))

    if (transfer === undefined || !transfer.broadcast) return undefined

    if (transfer.settled) {
      return { network: transfer.network, confirmations: STABLECOIN_CONFIRMATIONS, final: true }
    }

    return { network: transfer.network, confirmations: confirmationsOfRejection(transfer.rejectedWith), final: false }
  }
}

/** Confirmations a rejected transaction had, or none while the payment is only accepted. */
function confirmationsOfRejection(reasonCode: string | undefined): number {
  if (reasonCode === undefined) return 0

  const known = Object.values(StablecoinReasonCode).find((code) => code === reasonCode)

  return known === undefined ? 0 : REJECTION_AFTER_CONFIRMATIONS[known]
}
