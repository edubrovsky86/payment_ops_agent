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
