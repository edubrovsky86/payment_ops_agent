import { CURRENCY_SCALE, minorUnitsPerMajor } from './currency'

import type { Money } from './money'

const DIGITS_PER_GROUP = 3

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

function groupThousands(digits: string): string {
  const groups: string[] = []

  for (let end = digits.length; end > 0; end -= DIGITS_PER_GROUP) {
    groups.unshift(digits.slice(Math.max(0, end - DIGITS_PER_GROUP), end))
  }

  return groups.join(',')
}
