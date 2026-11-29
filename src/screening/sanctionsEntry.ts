/** What kind of party a list entry describes. */
export const SanctionsEntryKind = {
  Individual: 'individual',
  Entity: 'entity',
} as const
export type SanctionsEntryKind = (typeof SanctionsEntryKind)[keyof typeof SanctionsEntryKind]

/** One entry of a sanctions or risk list: a listed name, its aliases and any known wallet addresses. */
export interface SanctionsEntry {
  readonly id: string
  readonly name: string
  readonly aliases: readonly string[]
  readonly kind: SanctionsEntryKind
  readonly program: string
  readonly walletAddresses: readonly string[]
}
