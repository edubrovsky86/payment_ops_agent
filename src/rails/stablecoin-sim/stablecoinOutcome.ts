import { ValidationError } from '../../errors'
import { StablecoinReasonCode } from '../../../contract/rails/stablecoinReasonCode'
import { EVM_ADDRESS_PATTERN, STABLECOIN_CURRENCY, StablecoinNetwork } from './stablecoinNetwork'

import type { RailInstruction } from '../rail'
import type { StablecoinScenario } from './stablecoinScenario'

/** What the chain does with a payment. */
export type StablecoinOutcome = Unbroadcastable | Settles | Rejected

/** Tags of `StablecoinOutcome`. */
export const StablecoinOutcomeType = {
  Unbroadcastable: 'unbroadcastable',
  Settles: 'settles',
  Rejected: 'rejected',
} as const

/** The payment cannot be broadcast: the address or network is malformed. */
export interface Unbroadcastable {
  readonly type: typeof StablecoinOutcomeType.Unbroadcastable
}

/** The transaction reaches finality. */
export interface Settles {
  readonly type: typeof StablecoinOutcomeType.Settles
  readonly network: StablecoinNetwork
}

/** The transaction is broadcast, then fails before finality. */
export interface Rejected {
  readonly type: typeof StablecoinOutcomeType.Rejected
  readonly network: StablecoinNetwork
  readonly reasonCode: StablecoinReasonCode
}

/**
 * Decides what the chain does with a payment.
 * @param instruction - the payment, in USDC with the creditor's network set
 * @param scenario - what the simulated chain does
 * @returns the outcome
 * @throws ValidationError when the currency is not USDC
 */
export function planOutcome(instruction: RailInstruction, scenario: StablecoinScenario): StablecoinOutcome {
  if (instruction.currency !== STABLECOIN_CURRENCY) {
    throw new ValidationError(`The stablecoin rail only moves ${STABLECOIN_CURRENCY}, got ${instruction.currency}`)
  }

  const address = instruction.creditor.account
  const network = knownNetwork(instruction.creditor.network)
  if (!network || !EVM_ADDRESS_PATTERN.test(address)) return { type: StablecoinOutcomeType.Unbroadcastable }

  const reasonCode = rejectionCode(instruction, network, scenario)

  return reasonCode
    ? { type: StablecoinOutcomeType.Rejected, network, reasonCode }
    : { type: StablecoinOutcomeType.Settles, network }
}

function rejectionCode(
  instruction: RailInstruction,
  network: StablecoinNetwork,
  scenario: StablecoinScenario,
): StablecoinReasonCode | undefined {
  const address = instruction.creditor.account.toLowerCase()

  if (scenario.flaggedAddresses.some((flagged) => flagged.toLowerCase() === address)) {
    return StablecoinReasonCode.AddressFlagged
  }

  const home = Object.entries(scenario.addressNetworks).find(([known]) => known.toLowerCase() === address)?.[1]
  if (home && home !== network) return StablecoinReasonCode.WrongNetwork

  if (scenario.droppedPayments.includes(instruction.paymentId)) return StablecoinReasonCode.Unconfirmed

  return undefined
}

function knownNetwork(network: string | undefined): StablecoinNetwork | undefined {
  return Object.values(StablecoinNetwork).find((known) => known === network)
}
