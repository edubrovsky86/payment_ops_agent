import { z } from 'zod'

/** Canonical decimal integer: no plus sign, no leading zeros, no `-0`. One text per value. */
const WIRE_INTEGER = /^(0|-?[1-9]\d*)$/
/** Amounts must fit a Postgres `bigint` column. */
const INT64_MIN = -(2n ** 63n)
const INT64_MAX = 2n ** 63n - 1n

const minorUnitsBigint = z.bigint().brand<'MinorUnits'>()

/** An amount in the smallest unit of its currency. Never mix currencies: pair it with a `Currency`. */
export type MinorUnits = z.infer<typeof minorUnitsBigint>

function isInt64(text: string): boolean {
  if (!WIRE_INTEGER.test(text)) return true

  const value = BigInt(text)

  return value >= INT64_MIN && value <= INT64_MAX
}

/** JSON form of `MinorUnits`: a decimal string decoded to a branded `bigint` (and encoded back with `z.encode`). */
export const minorUnitsSchema = z.codec(
  z.string().regex(WIRE_INTEGER).refine(isInt64, 'Amount is outside the signed 64-bit range'),
  minorUnitsBigint,
  {
    decode: (text) => minorUnitsBigint.parse(BigInt(text)),
    encode: (amount) => amount.toString(),
  },
)

/** Like `minorUnitsSchema`, but only accepts amounts above zero (payment and instruction amounts). */
export const positiveMinorUnitsSchema = minorUnitsSchema.refine((amount) => amount > 0n, 'Amount must be above zero')

/**
 * Brands a `bigint` as minor units.
 * @param value - amount in the smallest unit of its currency
 * @returns the branded amount
 */
export function toMinorUnits(value: bigint): MinorUnits {
  return minorUnitsBigint.parse(value)
}
