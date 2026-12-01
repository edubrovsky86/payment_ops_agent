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

/**
 * SAMPLE DATA, NOT A REAL SANCTIONS LIST. A small, fictional list in the shape of the public OFAC SDN list
 * (name, aliases, program, wallet addresses), used by the demo and the tests. Production screening would load
 * the full, current official lists and keep them up to date.
 */
export const SAMPLE_SANCTIONS_LIST: readonly SanctionsEntry[] = [
  {
    id: 'SAMPLE-1001',
    name: 'Viktor Andreyevich Morozov',
    aliases: ['Victor Morozov', 'Viktor Morozoff'],
    kind: SanctionsEntryKind.Individual,
    program: 'SAMPLE-RUSSIA',
    walletAddresses: [],
  },
  {
    id: 'SAMPLE-1002',
    name: 'Northern Star Trading Company Ltd',
    aliases: ['Severnaya Zvezda Trading'],
    kind: SanctionsEntryKind.Entity,
    program: 'SAMPLE-RUSSIA',
    walletAddresses: [],
  },
  {
    id: 'SAMPLE-1003',
    name: 'Muhammad Al-Rashidi',
    aliases: ['Mohammed al Rashidi', 'Mohamed Alrashidi'],
    kind: SanctionsEntryKind.Individual,
    program: 'SAMPLE-CT',
    walletAddresses: [],
  },
  {
    id: 'SAMPLE-1004',
    name: 'Golden Crescent Exchange FZE',
    aliases: ['GC Exchange'],
    kind: SanctionsEntryKind.Entity,
    program: 'SAMPLE-IRAN',
    walletAddresses: ['0x7f3a9c1d5e8b2046a1c9d3e7f5b80246acde1357'],
  },
  {
    id: 'SAMPLE-1005',
    name: 'Jose Luis Hernandez Castillo',
    aliases: ['Jose Hernandez Castillo'],
    kind: SanctionsEntryKind.Individual,
    program: 'SAMPLE-NARCOTICS',
    walletAddresses: [],
  },
  {
    id: 'SAMPLE-1006',
    name: 'Blue Lotus Capital Partners',
    aliases: [],
    kind: SanctionsEntryKind.Entity,
    program: 'SAMPLE-DPRK',
    walletAddresses: ['0x1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e'],
  },
  {
    id: 'SAMPLE-1007',
    name: 'Ahmad Karim Nazari',
    aliases: ['Ahmed Karim Nazary'],
    kind: SanctionsEntryKind.Individual,
    program: 'SAMPLE-CT',
    walletAddresses: [],
  },
  {
    id: 'SAMPLE-1008',
    name: 'Sergei Ivanovich Volkov',
    aliases: ['Sergey Volkov'],
    kind: SanctionsEntryKind.Individual,
    program: 'SAMPLE-RUSSIA',
    walletAddresses: ['0xa0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d'],
  },
]
