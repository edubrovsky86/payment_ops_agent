import { z } from 'zod'

import { ValidationError } from '../errors/app.errors'
import { CURRENCY_SCALE, currencySchema, minorUnitsPerMajor } from './currency'
import { minorUnitsSchema, toMinorUnits } from './minor-units'

import type { Currency } from './currency'
import type { MinorUnits } from './minor-units'

const DIGITS_PER_GROUP = 3

const MINUS_SIGN = '-'
/** Matches a human-entered decimal amount: optional minus sign, digits, optional fraction. */
const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/

/** An amount and the currency it is in. */
export interface Money {
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** Schema for `Money`, with the amount as a decimal string of minor units. */
export const moneySchema = z.object({ amount: minorUnitsSchema, currency: currencySchema })

function groupThousands(digits: string): string {
  const groups: string[] = []

  for (let end = digits.length; end > 0; end -= DIGITS_PER_GROUP) {
    groups.unshift(digits.slice(Math.max(0, end - DIGITS_PER_GROUP), end))
  }

  return groups.join(',')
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
  const divisor = minorUnitsPerMajor(money.currency)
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

  return { amount: toMinorUnits(sign === MINUS_SIGN ? -magnitude : magnitude), currency }
}
