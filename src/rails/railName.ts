/** The simulated rails. */
export const RailName = {
  Sepa: 'sepa',
  Stablecoin: 'stablecoin',
} as const
export type RailName = (typeof RailName)[keyof typeof RailName]
