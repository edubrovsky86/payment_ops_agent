import type { MatchBasis, PartyRole, SanctionsEntryKind } from './constants'

/** One entry of a sanctions or risk list: a listed name, its aliases and any known wallet addresses. */
export interface SanctionsEntry {
  readonly id: string
  readonly name: string
  readonly aliases: readonly string[]
  readonly kind: SanctionsEntryKind
  readonly program: string
  readonly walletAddresses: readonly string[]
}

/** A party of the payment matched a list entry. `matchedOn` is the listed name, alias or address that matched. */
export interface ScreeningMatch {
  readonly type: 'screeningMatch'
  readonly party: PartyRole
  readonly basis: MatchBasis
  readonly entry: SanctionsEntry
  readonly matchedOn: string
  readonly score: number
}

/** No party of the payment matched any list entry. */
export interface ScreeningClear {
  readonly type: 'screeningClear'
}

/** Outcome of screening a payment. */
export type ScreeningResult = ScreeningMatch | ScreeningClear
