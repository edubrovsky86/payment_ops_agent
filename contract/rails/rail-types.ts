import { z } from 'zod'

const MAX_NETWORK_LENGTH = 32

/** A network is a short lower-case slug (`base`, `ethereum`), so it cannot carry personal data or instructions. */
const NETWORK_PATTERN = /^[a-z0-9_-]+$/

/** The simulated rails. */
export const RailName = {
  Sepa: 'sepa',
  Stablecoin: 'stablecoin',
} as const
export type RailName = (typeof RailName)[keyof typeof RailName]

/** Networks the stablecoin rail sends on. All are EVM networks. Stored values never change. */
export const StablecoinNetwork = {
  Ethereum: 'ethereum',
  Base: 'base',
  Bnb: 'bnb',
} as const
export type StablecoinNetwork = (typeof StablecoinNetwork)[keyof typeof StablecoinNetwork]

/** The addresses that exist on each network. Addresses are compared without case. */
export type AddressRegistry = Readonly<Partial<Record<StablecoinNetwork, readonly string[]>>>

export const stablecoinNetworkSchema = z.enum(StablecoinNetwork)

/**
 * Looks an address up in an address registry.
 * @param registry - the addresses on each network
 * @param address - the address, in any case
 * @returns the networks that list the address, in `StablecoinNetwork` order; empty when none does
 */
export function networksOfAddress(registry: AddressRegistry, address: string): StablecoinNetwork[] {
  const wanted = address.toLowerCase()

  return Object.values(StablecoinNetwork).filter((network) =>
    (registry[network] ?? []).some((known) => known.toLowerCase() === wanted),
  )
}

/**
 * Block confirmations before a stablecoin transfer is final. Simulated: small, so the demo shows the wait without
 * being slow.
 */
export const STABLECOIN_CONFIRMATIONS = 3

/** A debtor or creditor: a name and an IBAN or wallet address. */
export const partySchema = z.object({
  name: z.string().min(1),
  account: z.string().min(1),
  network: z.string().max(MAX_NETWORK_LENGTH).regex(NETWORK_PATTERN).optional(),
})
export type Party = z.infer<typeof partySchema>
