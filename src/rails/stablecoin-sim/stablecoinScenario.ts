import { readFile } from 'node:fs/promises'

import { z } from 'zod'

import { paymentIdSchema } from '../../../contract/ids/entityIds'
import { StablecoinNetwork } from './stablecoinNetwork'

/** Time between two simulated confirmations. Fast enough for a live demo, slow enough to see the count move. */
export const DEFAULT_CONFIRMATION_INTERVAL_MS = 2_000

/** What the simulated chain does, so runs are deterministic. Addresses are compared without case. */
export const stablecoinScenarioSchema = z.strictObject({
  confirmationIntervalMs: z.number().int().positive().default(DEFAULT_CONFIRMATION_INTERVAL_MS),
  /** Addresses on the risk list: payments to them are rejected with `SC_ADDRESS_FLAGGED`. */
  flaggedAddresses: z.array(z.string().min(1)).default([]),
  /** Addresses that exist only on one network: a payment on another network gets `SC_WRONG_NETWORK`. */
  addressNetworks: z.record(z.string().min(1), z.enum(StablecoinNetwork)).default({}),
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
