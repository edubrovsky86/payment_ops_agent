import { ValidationError } from '../errors/requestErrors'
import { CURRENCY_SCALE } from './currency'
import { toMinorUnits } from './minorUnits'

import type { Currency } from './currency'
import type { Money } from './money'

/** Matches a human-entered decimal amount: optional minus sign, digits, optional fraction. */
const MINUS_SIGN = '-'
const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/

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
