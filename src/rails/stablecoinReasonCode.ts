/** Stablecoin reason codes. These are the simulator's own codes, not a standard. */
export const StablecoinReasonCode = {
  Unconfirmed: 'SC_UNCONFIRMED',
  WrongNetwork: 'SC_WRONG_NETWORK',
  AddressFlagged: 'SC_ADDRESS_FLAGGED',
} as const
export type StablecoinReasonCode = (typeof StablecoinReasonCode)[keyof typeof StablecoinReasonCode]
