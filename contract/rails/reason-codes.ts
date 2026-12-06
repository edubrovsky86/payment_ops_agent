import { z } from 'zod'

import { RailName } from './rail-types'

/** Every reason code a rail can give. */
export type ReasonCode = SepaReasonCode | StablecoinReasonCode

/** SEPA reason codes: ISO 20022 external status reason codes. Values are stored and never renamed. */
export const SepaReasonCode = {
  IncorrectAccountNumber: 'AC01',
  ClosedAccount: 'AC04',
  InsufficientFunds: 'AM04',
  TimeoutAtCreditorAgent: 'AB05',
  NameMismatch: 'BE01',
  DuplicatePayment: 'DUPL',
  ReasonNotSpecified: 'MS03',
  NarrativeReason: 'NARR',
  RegulatoryReason: 'RR04',
} as const
export type SepaReasonCode = (typeof SepaReasonCode)[keyof typeof SepaReasonCode]

/** Stablecoin reason codes. These are the simulator's own codes, not a standard. */
export const StablecoinReasonCode = {
  Unconfirmed: 'SC_UNCONFIRMED',
  WrongNetwork: 'SC_WRONG_NETWORK',
  AddressFlagged: 'SC_ADDRESS_FLAGGED',
} as const
export type StablecoinReasonCode = (typeof StablecoinReasonCode)[keyof typeof StablecoinReasonCode]

/** Reason codes of each rail. */
export const REASON_CODES_BY_RAIL: Readonly<Record<RailName, readonly ReasonCode[]>> = {
  [RailName.Sepa]: Object.values(SepaReasonCode),
  [RailName.Stablecoin]: Object.values(StablecoinReasonCode),
}

/** Schema for `ReasonCode`. */
export const reasonCodeSchema = z.enum([...Object.values(SepaReasonCode), ...Object.values(StablecoinReasonCode)])

/**
 * Tells whether a rail can give a reason code.
 * @param rail - the rail
 * @param code - the reason code
 * @returns true when the code belongs to the rail
 */
export function isReasonCodeOfRail(rail: RailName, code: ReasonCode): boolean {
  return REASON_CODES_BY_RAIL[rail].includes(code)
}
