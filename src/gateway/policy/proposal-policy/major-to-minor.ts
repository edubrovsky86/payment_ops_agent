import { minorUnitsPerMajor } from '../../../../contract/money/currency'

import type { Currency } from '../../../../contract/money/currency'

export function majorToMinor(major: bigint, currency: Currency): bigint {
  return major * minorUnitsPerMajor(currency)
}
