import { STABLECOIN_CONFIRMATIONS, StablecoinNetwork } from '../../../contract/rails/railTypes'

/** Reads what the chain says about transfers and addresses. Read-only: it cannot send or change anything. */
export interface ChainReader {
  /**
   * Looks up the on-chain state of a payment's transfer.
   * @param paymentId - the payment that was broadcast
   * @returns the transfer, or undefined when nothing was broadcast for it
   */
  readTransfer(paymentId: string): Promise<ChainTransfer | undefined>

  /**
   * Looks up on which networks an address exists.
   * @param address - the real address, in any case
   * @returns the networks, in `StablecoinNetwork` order; empty when the chain has no record of the address
   */
  networksOf(address: string): Promise<readonly StablecoinNetwork[]>
}

/** What the chain holds about one transfer. */
export interface ChainTransfer {
  readonly network: string
  /** Confirmations so far. Absent when the reader does not know them. */
  readonly confirmations?: number
  /** True once the transfer is final and cannot be undone. */
  readonly final: boolean
}

/** The addresses that exist on each network. Lists are compared without case. */
export type AddressRegistry = Readonly<Partial<Record<StablecoinNetwork, readonly string[]>>>

/** What the payment tables record of a stablecoin payment on the chain. */
export interface RecordedTransfer {
  /** The network the payment was sent on. */
  readonly network: string
  readonly settled: boolean
  /** Whether the rail accepted, settled or rejected the payment, which is when the transaction was broadcast. */
  readonly broadcast: boolean
}

/**
 * What the chain holds about a transfer, read from what the payment tables record, for a process that has no chain
 * (the case processor). A settled payment is final. Any other broadcast payment is not final, with its
 * confirmations left out: the tables do not record them. The network is the one the payment was sent on. A payment
 * with no rail event was never broadcast.
 * @param transfer - the recorded transfer, or undefined when the payment is unknown or not a stablecoin payment
 * @returns the transfer, or undefined when nothing was broadcast
 */
export function chainTransferOf(transfer: RecordedTransfer | undefined): ChainTransfer | undefined {
  if (transfer === undefined || !transfer.broadcast) return undefined

  if (transfer.settled) {
    return { network: transfer.network, confirmations: STABLECOIN_CONFIRMATIONS, final: true }
  }

  return { network: transfer.network, final: false }
}

/**
 * Looks an address up in an address registry.
 * @param registry - the addresses on each network
 * @param address - the address, in any case
 * @returns the networks that list the address, in `StablecoinNetwork` order; empty when none does
 */
export function networksInRegistry(registry: AddressRegistry, address: string): StablecoinNetwork[] {
  const wanted = address.toLowerCase()

  return Object.values(StablecoinNetwork).filter((network) =>
    (registry[network] ?? []).some((known) => known.toLowerCase() === wanted),
  )
}
