import { z } from 'zod'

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

/** Amounts are written in base 10. */
export const DECIMAL_BASE = 10n

/**
 * How many minor units make one major unit of the currency (100 for EUR, 1,000,000 for USDC).
 * @param currency - the currency
 * @returns 10 to the power of the currency's scale
 */
export function minorUnitsPerMajor(currency: Currency): bigint {
  return DECIMAL_BASE ** BigInt(CURRENCY_SCALE[currency])
}

/** Schema for `Currency`. */
export const currencySchema = z.enum(Currency)
