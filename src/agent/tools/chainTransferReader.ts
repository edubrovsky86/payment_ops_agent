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

/** Reads the recorded transfers of stablecoin payments. `ChainTransferRepository` implements it on Postgres. */
export interface ChainTransferReader {
  /** The recorded transfer of a stablecoin payment, or `undefined` when it is unknown or not on that rail. */
  findTransfer(paymentId: PaymentId): Promise<RecordedTransfer | undefined>
}
