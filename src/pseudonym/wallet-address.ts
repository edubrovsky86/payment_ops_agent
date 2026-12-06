import { foldText } from './detection/text-folding/text-folding'

/** An EVM address: `0x` and 40 hex digits (20 bytes). */
const EVM_ADDRESS = /^0x[0-9a-f]{40}$/
/** An EVM address with or without `0x`, plus any letters or digits stuck to it. */
const EVM_ADDRESS_LENGTH = 40
export const EVM_WALLET = new RegExp(`(?<![a-z0-9])(?:0x)?[0-9a-f]{${EVM_ADDRESS_LENGTH}}[a-z0-9]*`, 'g')
/** Bech32 addresses (Bitcoin, Litecoin, Cosmos chains and others): human-readable part, `1`, then data. */
export const BECH32_PREFIX_LIST = [
  'bc',
  'tb',
  'ltc',
  'cosmos',
  'osmo',
  'bnb',
  'addr',
  'cro',
  'terra',
  'kava',
  'juno',
  'sei',
  'inj',
  'one',
]
const BECH32_PREFIXES = BECH32_PREFIX_LIST.join('|')
const BECH32_DATA_MIN = 20
const BECH32_DATA_MAX = 100
export const BECH32_WALLET = new RegExp(
  `(?<![a-z0-9])(?:${BECH32_PREFIXES})1[a-z0-9]{${BECH32_DATA_MIN},${BECH32_DATA_MAX}}[a-z0-9]*`,
  'g',
)
/** Base58 addresses: Bitcoin legacy (`1`, `3`), Tron (`T`, 34 characters), XRP (`r`). Case is already folded away. */
export const BASE58_WALLET = /(?<![a-z0-9])(?:[13][a-z0-9]{25,34}|t[a-z0-9]{33}|r[a-z0-9]{24,34})(?![a-z0-9])/g

/**
 * Tells whether an account string is an EVM wallet address.
 * @param account - the account as written
 * @returns true for `0x` (any case) and 40 hex digits
 */
export function isWalletAddress(account: string): boolean {
  return EVM_ADDRESS.test(foldText(account).folded)
}
