import { Currency } from '../../types/money'
import { StablecoinReasonCode } from '../reason-codes'

/** Block confirmations before a transfer is final. Simulated: small, so the demo shows the wait without being slow. */
export const STABLECOIN_CONFIRMATIONS = 3

/** Time between two simulated confirmations. Fast enough for a live demo, slow enough to see the count move. */
export const DEFAULT_CONFIRMATION_INTERVAL_MS = 2_000

/** The only currency this rail moves. */
export const STABLECOIN_CURRENCY = Currency.Usdc

/** Networks the simulator knows. Stored values never change. */
export const StablecoinNetwork = {
  Ethereum: 'ethereum',
  Base: 'base',
  Bnb: 'bnb',
} as const
export type StablecoinNetwork = (typeof StablecoinNetwork)[keyof typeof StablecoinNetwork]

/**
 * Decimals of the USDC token contract on each network. The Binance-Peg version on BNB Chain has 18, which is
 * why on-chain raw amounts are converted instead of used as ledger units.
 */
export const NETWORK_DECIMALS = {
  [StablecoinNetwork.Ethereum]: 6,
  [StablecoinNetwork.Base]: 6,
  [StablecoinNetwork.Bnb]: 18,
} as const satisfies Record<StablecoinNetwork, number>

/** An EVM address: `0x` and 40 hex digits. All simulated networks are EVM networks. */
export const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/

/** Event kinds in ids: `<paymentId>:<kind>`. */
export const EventKind = {
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
} as const
export type EventKind = (typeof EventKind)[keyof typeof EventKind]

/**
 * Confirmations a transaction has when the chain rejects it. Always below `STABLECOIN_CONFIRMATIONS`: after
 * finality there is no failure event and no recall.
 */
export const REJECTION_AFTER_CONFIRMATIONS = {
  [StablecoinReasonCode.Unconfirmed]: STABLECOIN_CONFIRMATIONS - 1,
  [StablecoinReasonCode.WrongNetwork]: 1,
  [StablecoinReasonCode.AddressFlagged]: 1,
} as const satisfies Record<StablecoinReasonCode, number>
