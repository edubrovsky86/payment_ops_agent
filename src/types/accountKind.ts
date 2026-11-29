/** Whose money an account holds. */
export const AccountKind = {
  Customer: 'customer',
  System: 'system',
} as const
export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind]
