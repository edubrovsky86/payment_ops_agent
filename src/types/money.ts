import { z } from 'zod'

import { ValidationError } from '../errors'

/** Supported currencies. */
export const Currency = {
  Eur: 'EUR',
  Usdc: 'USDC',
} as const
export type Currency = (typeof Currency)[keyof typeof Currency]

/** Decimal places of each currency. The scale belongs to the currency in our ledger, not to the chain. */
export const CURRENCY_SCALE = {
  [Currency.Eur]: 2,
  [Currency.Usdc]: 6,
} as const satisfies Record<Currency, number>

/** Canonical decimal integer: no plus sign, no leading zeros, no `-0`. One text per value. */
const WIRE_INTEGER = /^(0|-?[1-9]\d*)$/
/** Amounts must fit a Postgres `bigint` column. */
const INT64_MIN = -(2n ** 63n)
const INT64_MAX = 2n ** 63n - 1n
/** Matches a human-entered decimal amount: optional minus sign, digits, optional fraction. */
const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/
const DIGITS_PER_GROUP = 3
const DECIMAL_BASE = 10n

const minorUnitsBigint = z.bigint().brand<'MinorUnits'>()

/** An amount in the smallest unit of its currency. Never mix currencies: pair it with a `Currency`. */
export type MinorUnits = z.infer<typeof minorUnitsBigint>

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

/** Schema for `Currency`. */
export const currencySchema = z.enum(Currency)

/** An amount and the currency it is in. */
export interface Money {
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** Schema for `Money`, with the amount as a decimal string of minor units. */
export const moneySchema = z.object({ amount: minorUnitsSchema, currency: currencySchema })

/**
 * Brands a `bigint` as minor units.
 * @param value - amount in the smallest unit of its currency
 * @returns the branded amount
 */
export function toMinorUnits(value: bigint): MinorUnits {
  return minorUnitsBigint.parse(value)
}

/**
 * Formats an amount for display using the currency's scale, with thousands separators.
 * Shows every digit of the scale, so nothing is hidden or rounded.
 * @param money - amount and currency
 * @param options - `includeCode` appends the currency code (default true)
 * @returns for example `1,200.50 EUR`
 */
export function formatMoney(money: Money, options: { readonly includeCode?: boolean } = {}): string {
  const scale = CURRENCY_SCALE[money.currency]
  const negative = money.amount < 0n
  const absolute = negative ? 0n - money.amount : money.amount
  const divisor = DECIMAL_BASE ** BigInt(scale)
  const whole = groupThousands((absolute / divisor).toString())
  const fraction = (absolute % divisor).toString().padStart(scale, '0')
  const text = `${negative ? '-' : ''}${whole}.${fraction}`
  return options.includeCode === false ? text : `${text} ${money.currency}`
}

/**
 * Parses a decimal amount in major units (`1200.5`) into minor units. Rejects, instead of rounding, any
 * digits finer than the currency's scale.
 * @param text - plain decimal text without grouping separators or currency code
 * @param currency - currency whose scale applies
 * @returns the amount in minor units
 * @throws ValidationError when the text is not a decimal number or has too many decimal places
 */
export function parseMoney(text: string, currency: Currency): Money {
  const match = DECIMAL_AMOUNT.exec(text.trim())
  if (!match) throw new ValidationError(`Not a decimal amount: ${text}`)
  const [, sign = '', whole = '0', fraction = ''] = match
  const scale = CURRENCY_SCALE[currency]
  if (fraction.length > scale) {
    throw new ValidationError(`${currency} has ${scale} decimal places, got ${fraction.length}`)
  }
  const magnitude = BigInt(whole + fraction.padEnd(scale, '0'))
  return { amount: toMinorUnits(sign === '-' ? -magnitude : magnitude), currency }
}

function groupThousands(digits: string): string {
  const groups: string[] = []
  for (let end = digits.length; end > 0; end -= DIGITS_PER_GROUP) {
    groups.unshift(digits.slice(Math.max(0, end - DIGITS_PER_GROUP), end))
  }
  return groups.join(',')
}

function isInt64(text: string): boolean {
  if (!WIRE_INTEGER.test(text)) return true
  const value = BigInt(text)
  return value >= INT64_MIN && value <= INT64_MAX
}
