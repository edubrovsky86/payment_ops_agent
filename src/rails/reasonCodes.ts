import { z } from 'zod'

import { RailName } from '../types/railName'
import { SepaReasonCode } from './sepaReasonCode'
import { StablecoinReasonCode } from './stablecoinReasonCode'

/** Every reason code a rail can give. */
export type ReasonCode = SepaReasonCode | StablecoinReasonCode

/** Reason codes of each rail. */
export const REASON_CODES_BY_RAIL = {
  [RailName.Sepa]: Object.values(SepaReasonCode),
  [RailName.Stablecoin]: Object.values(StablecoinReasonCode),
} as const satisfies Record<RailName, readonly ReasonCode[]>

/** Schema for `ReasonCode`. */
export const reasonCodeSchema = z.enum([...Object.values(SepaReasonCode), ...Object.values(StablecoinReasonCode)])

/**
 * Tells whether a rail can give a reason code.
 * @param rail - the rail
 * @param code - the reason code
 * @returns true when the code belongs to the rail
 */
export function isReasonCodeOfRail(rail: RailName, code: ReasonCode): boolean {
  return (REASON_CODES_BY_RAIL[rail] as readonly ReasonCode[]).includes(code)
}
