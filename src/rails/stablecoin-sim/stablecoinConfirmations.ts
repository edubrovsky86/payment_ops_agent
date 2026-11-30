import { StablecoinReasonCode } from '../../../contract/rails/stablecoinReasonCode'

/** Block confirmations before a transfer is final. Simulated: small, so the demo shows the wait without being slow. */
export const STABLECOIN_CONFIRMATIONS = 3

/**
 * Confirmations a transaction has when the chain rejects it. Always below `STABLECOIN_CONFIRMATIONS`: after
 * finality there is no failure event and no recall.
 */
export const REJECTION_AFTER_CONFIRMATIONS = {
  [StablecoinReasonCode.Unconfirmed]: STABLECOIN_CONFIRMATIONS - 1,
  [StablecoinReasonCode.WrongNetwork]: 1,
  [StablecoinReasonCode.AddressFlagged]: 1,
} as const satisfies Record<StablecoinReasonCode, number>
