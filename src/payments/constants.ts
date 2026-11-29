import { RailName } from '../types/constants'
import { Currency } from '../types/money'

/** The currency each rail moves. There is no foreign exchange, so a payment's currency is its rail's. */
export const RAIL_CURRENCY = {
  [RailName.Sepa]: Currency.Eur,
  [RailName.Stablecoin]: Currency.Usdc,
} as const satisfies Record<RailName, Currency>

/** The account roles a payment posting moves money between. */
export const AccountRole = {
  Customer: 'customer',
  Holds: 'holds',
  Suspense: 'suspense',
  RailSettlement: 'rail_settlement',
} as const
export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole]

/** The suffix of each rail's system accounts, as seeded (`holds_sepa`, `holds_stable`). */
export const RAIL_ACCOUNT_SUFFIX = {
  [RailName.Sepa]: 'sepa',
  [RailName.Stablecoin]: 'stable',
} as const satisfies Record<RailName, string>

/** Event kinds of the payment events the service records itself. The rail's own events keep the rail's ids. */
export const InternalEventKind = {
  Created: 'created',
  Submitted: 'submitted',
  Refused: 'refused',
} as const
