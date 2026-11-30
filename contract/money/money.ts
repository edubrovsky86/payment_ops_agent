import { z } from 'zod'

import { currencySchema } from './currency'
import { minorUnitsSchema } from './minorUnits'

import type { Currency } from './currency'
import type { MinorUnits } from './minorUnits'

/** An amount and the currency it is in. */
export interface Money {
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** Schema for `Money`, with the amount as a decimal string of minor units. */
export const moneySchema = z.object({ amount: minorUnitsSchema, currency: currencySchema })
