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

/** Schema for `Currency`. */
export const currencySchema = z.enum(Currency)
