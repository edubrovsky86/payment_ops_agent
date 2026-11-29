/** The account roles a payment posting moves money between. */
export const AccountRole = {
  Customer: 'customer',
  Holds: 'holds',
  Suspense: 'suspense',
  RailSettlement: 'rail_settlement',
} as const
export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole]
