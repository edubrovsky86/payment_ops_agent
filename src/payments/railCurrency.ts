import { RailName } from '../../contract/rails/railTypes'
import { Currency } from '../../contract/money/currency'

/** The currency each rail moves. There is no foreign exchange, so a payment's currency is its rail's. */
export const RAIL_CURRENCY = {
  [RailName.Sepa]: Currency.Eur,
  [RailName.Stablecoin]: Currency.Usdc,
} as const satisfies Record<RailName, Currency>
