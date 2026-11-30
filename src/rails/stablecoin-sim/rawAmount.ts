import { ValidationError } from '../../errors'
import { CURRENCY_SCALE } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { STABLECOIN_CURRENCY } from './stablecoinNetwork'

import type { MinorUnits } from '../../../contract/money/minorUnits'

const DECIMAL_BASE = 10n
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
