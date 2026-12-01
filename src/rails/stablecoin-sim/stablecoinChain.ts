import { ValidationError } from '../../errors'
import { CURRENCY_SCALE, Currency, DECIMAL_BASE } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { StablecoinReasonCode } from '../../../contract/rails/reasonCodes'
import { STABLECOIN_CONFIRMATIONS, StablecoinNetwork } from '../../../contract/rails/railTypes'

import type { MinorUnits } from '../../../contract/money/minorUnits'

/** The only currency this rail moves. */
export const STABLECOIN_CURRENCY = Currency.Usdc

/** Re-exported for the eval runner's scripted model. Other code imports it from `contract/rails/railTypes`. */
export { StablecoinNetwork } from '../../../contract/rails/railTypes'

/** An EVM address: `0x` and 40 hex digits. All simulated networks are EVM networks. */
export const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/

/**
 * Decimals of the USDC token contract on each network. The Binance-Peg version on BNB Chain has 18, which is
 * why on-chain raw amounts are converted instead of used as ledger units.
 */
export const NETWORK_DECIMALS = {
  [StablecoinNetwork.Ethereum]: 6,
  [StablecoinNetwork.Base]: 6,
  [StablecoinNetwork.Bnb]: 18,
} as const satisfies Record<StablecoinNetwork, number>

/**
 * Confirmations a transaction has when the simulated chain rejects it. Always below `STABLECOIN_CONFIRMATIONS`:
 * after finality there is no failure event and no recall. A simulator fact, not a chain one: a real chain has no
 * rejection at a fixed depth (a dropped transaction never confirms, a reverted one confirms as failed).
 */
export const REJECTION_AFTER_CONFIRMATIONS = {
  [StablecoinReasonCode.Unconfirmed]: STABLECOIN_CONFIRMATIONS - 1,
  [StablecoinReasonCode.WrongNetwork]: 1,
  [StablecoinReasonCode.AddressFlagged]: 1,
} as const satisfies Record<StablecoinReasonCode, number>

const LEDGER_DECIMALS = CURRENCY_SCALE[STABLECOIN_CURRENCY]

/**
 * Converts ledger minor units to the raw amount of a token with the given decimals.
 * @param amount - amount in ledger minor units
 * @param tokenDecimals - decimals of the token contract on the chain
 * @returns the raw on-chain amount
 * @throws ValidationError when the token has fewer decimals than the ledger and digits would be lost
 */
export function toRawAmount(amount: MinorUnits, tokenDecimals: number): bigint {
  return rescale(amount, LEDGER_DECIMALS, tokenDecimals)
}

/**
 * Converts a raw on-chain amount to ledger minor units. Rejects, instead of rounding, any digits finer than
 * the ledger scale.
 * @param raw - the raw amount on the chain
 * @param tokenDecimals - decimals of the token contract on the chain
 * @returns the amount in ledger minor units
 * @throws ValidationError when the amount has digits finer than the ledger scale
 */
export function fromRawAmount(raw: bigint, tokenDecimals: number): MinorUnits {
  return toMinorUnits(rescale(raw, tokenDecimals, LEDGER_DECIMALS))
}

function rescale(value: bigint, fromDecimals: number, toDecimals: number): bigint {
  if (toDecimals >= fromDecimals) return value * DECIMAL_BASE ** BigInt(toDecimals - fromDecimals)

  const divisor = DECIMAL_BASE ** BigInt(fromDecimals - toDecimals)

  if (value % divisor !== 0n) {
    throw new ValidationError(`Amount ${value} has digits finer than ${toDecimals} decimals`)
  }

  return value / divisor
}
