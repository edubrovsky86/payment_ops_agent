import { readFile } from 'node:fs/promises'

import { z } from 'zod'

import { ValidationError } from '../../errors'
import { paymentIdSchema } from '../../../contract/ids/entityIds'
import { StablecoinReasonCode } from '../../../contract/rails/reasonCodes'
import { StablecoinNetwork, stablecoinNetworkSchema } from '../../../contract/rails/railTypes'
import { EVM_ADDRESS_PATTERN, STABLECOIN_CURRENCY } from './stablecoinChain'

import type { RailInstruction } from '../rail'

/** Time between two simulated confirmations. Fast enough for a live demo, slow enough to see the count move. */
export const DEFAULT_CONFIRMATION_INTERVAL_MS = 2_000

/** What the simulated chain does, so runs are deterministic. Addresses are compared without case. */
export const stablecoinScenarioSchema = z.strictObject({
  confirmationIntervalMs: z.number().int().positive().default(DEFAULT_CONFIRMATION_INTERVAL_MS),
  /** Addresses on the risk list: payments to them are rejected with `SC_ADDRESS_FLAGGED`. */
  flaggedAddresses: z.array(z.string().min(1)).default([]),
  /**
   * The address registry: the addresses that exist on each network. A payment to a listed address on a network
   * that does not list it gets `SC_WRONG_NETWORK`. An unlisted address is a fresh one, valid on every network.
   */
  networkAddresses: z.partialRecord(stablecoinNetworkSchema, z.array(z.string().min(1))).default({}),
  /** Payments whose transaction is dropped before finality (`SC_UNCONFIRMED`). */
  droppedPayments: z.array(paymentIdSchema).default([]),
})
export type StablecoinScenario = z.infer<typeof stablecoinScenarioSchema>

/**
 * Parses and validates scenario JSON.
 * @param json - parsed JSON of unknown shape
 * @returns the scenario, with defaults filled in
 */
export function parseStablecoinScenario(json: unknown): StablecoinScenario {
  return stablecoinScenarioSchema.parse(json)
}

/**
 * Reads a scenario file.
 * @param path - path of the JSON file
 * @returns the validated scenario
 */
export async function loadStablecoinScenario(path: string): Promise<StablecoinScenario> {
  const text = await readFile(path, 'utf8')
  return parseStablecoinScenario(JSON.parse(text))
}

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

/**
 * Looks an address up in the scenario's address registry.
 * @param scenario - what the simulated chain holds
 * @param address - the address, in any case
 * @returns the networks the address exists on, in `StablecoinNetwork` order; empty when it is not listed
 */
export function networksOf(scenario: StablecoinScenario, address: string): StablecoinNetwork[] {
  const wanted = address.toLowerCase()

  return Object.values(StablecoinNetwork).filter((network) =>
    (scenario.networkAddresses[network] ?? []).some((known) => known.toLowerCase() === wanted),
  )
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

  const homes = networksOf(scenario, address)
  if (homes.length > 0 && !homes.includes(network)) return StablecoinReasonCode.WrongNetwork

  if (scenario.droppedPayments.includes(instruction.paymentId)) return StablecoinReasonCode.Unconfirmed

  return undefined
}

function knownNetwork(network: string | undefined): StablecoinNetwork | undefined {
  return Object.values(StablecoinNetwork).find((known) => known === network)
}
