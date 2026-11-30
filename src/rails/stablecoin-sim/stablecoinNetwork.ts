import { Currency } from '../../../contract/money/currency'

/** The only currency this rail moves. */
export const STABLECOIN_CURRENCY = Currency.Usdc

/** Networks the simulator knows. Stored values never change. */
export const StablecoinNetwork = {
  Ethereum: 'ethereum',
  Base: 'base',
  Bnb: 'bnb',
} as const
export type StablecoinNetwork = (typeof StablecoinNetwork)[keyof typeof StablecoinNetwork]

/** An EVM address: `0x` and 40 hex digits. All simulated networks are EVM networks. */
export const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/
