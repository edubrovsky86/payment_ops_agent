import type { SanctionsEntry } from './sanctionsEntry'

/** Which side of the payment a screened party is. */
export const PartyRole = {
  Debtor: 'debtor',
  Creditor: 'creditor',
} as const
export type PartyRole = (typeof PartyRole)[keyof typeof PartyRole]

/** What a party was matched on. */
export const MatchBasis = {
  Name: 'name',
  WalletAddress: 'walletAddress',
} as const
export type MatchBasis = (typeof MatchBasis)[keyof typeof MatchBasis]

/** Tags of `ScreeningResult`. */
export const ScreeningResultType = {
  ScreeningMatch: 'screeningMatch',
  ScreeningClear: 'screeningClear',
} as const

/** A party of the payment matched a list entry. `matchedOn` is the listed name, alias or address that matched. */
export interface ScreeningMatch {
  readonly type: typeof ScreeningResultType.ScreeningMatch
  readonly party: PartyRole
  readonly basis: MatchBasis
  readonly entry: SanctionsEntry
  readonly matchedOn: string
  readonly score: number
}

/** No party of the payment matched any list entry. */
export interface ScreeningClear {
  readonly type: typeof ScreeningResultType.ScreeningClear
}

/** Outcome of screening a payment. */
export type ScreeningResult = ScreeningMatch | ScreeningClear
