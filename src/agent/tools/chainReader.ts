import { REJECTION_AFTER_CONFIRMATIONS, STABLECOIN_CONFIRMATIONS } from '../../rails/stablecoin-sim/stablecoinChain'
import { StablecoinReasonCode } from '../../../contract/rails/reasonCodes'

/** Reads what the chain says about a broadcast transfer. Read-only: it cannot send or change anything. */
export interface ChainReader {
  /**
   * Looks up the on-chain state of a payment's transfer.
   * @param paymentId - the payment that was broadcast
   * @returns the transfer, or undefined when nothing was broadcast for it
   */
  readTransfer(paymentId: string): Promise<ChainTransfer | undefined>
}

/** What the chain holds about one transfer. */
export interface ChainTransfer {
  readonly network: string
  /** Confirmations so far. */
  readonly confirmations: number
  /** True once the transfer is final and cannot be undone. */
  readonly final: boolean
}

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

/**
 * What the chain holds about a transfer, read from what the payment tables record, for a process that has no
 * simulator (the case processor). The rail events say how far the transfer got: settled means final, a rejection
 * stops before finality at the confirmations that reason code implies, and an accepted payment is in progress. The
 * network is the one the payment was sent on, which is what the simulated chain reports too. A payment with no
 * rail event was never broadcast.
 * @param transfer - the recorded transfer, or undefined when the payment is unknown or not a stablecoin payment
 * @returns the transfer, or undefined when nothing was broadcast
 */
export function chainTransferOf(transfer: RecordedTransfer | undefined): ChainTransfer | undefined {
  if (transfer === undefined || !transfer.broadcast) return undefined

  if (transfer.settled) {
    return { network: transfer.network, confirmations: STABLECOIN_CONFIRMATIONS, final: true }
  }

  return { network: transfer.network, confirmations: confirmationsOfRejection(transfer.rejectedWith), final: false }
}

/** Confirmations a rejected transaction had, or none while the payment is only accepted. */
function confirmationsOfRejection(reasonCode: string | undefined): number {
  if (reasonCode === undefined) return 0

  const known = Object.values(StablecoinReasonCode).find((code) => code === reasonCode)

  return known === undefined ? 0 : REJECTION_AFTER_CONFIRMATIONS[known]
}
