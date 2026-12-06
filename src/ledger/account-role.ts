/** The account roles postings move money between: the customer's account and each rail's system accounts. */
export const AccountRole = {
  Customer: 'customer',
  Holds: 'holds',
  Suspense: 'suspense',
  RailSettlement: 'rail_settlement',
} as const

export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole]
