import { EXACT_MATCH_SCORE, jaroWinkler } from './jaroWinkler'
import { normalizeName, sortTokens } from './normalizeName'
import { SAMPLE_SANCTIONS_LIST } from './sampleSanctionsList'
import { SANCTIONS_MATCH_THRESHOLD } from './sanctionsMatchThreshold'
import { MatchBasis, PartyRole, ScreeningResultType } from './screeningResult'

import type { ScreeningClear, ScreeningMatch, ScreeningResult } from './screeningResult'
import type { Party } from '../../contract/rails/railTypes'
import type { SanctionsEntry } from './sanctionsEntry'

/** Longest normalized name compared, in characters. Bounds the quadratic cost of a match on hostile input. */
export const MAX_COMPARED_NAME_LENGTH = 200

/** The two parties of a payment. */
export interface ScreenedPayment {
  readonly debtor: Party
  readonly creditor: Party
}

const CLEAR: ScreeningClear = { type: ScreeningResultType.ScreeningClear }

/**
 * Screens the debtor and the creditor of a payment (names and wallet addresses) against a sanctions list.
 * Returns the best match at or above `SANCTIONS_MATCH_THRESHOLD`, or clear. Pure and deterministic.
 */
export function screenPayment(
  payment: ScreenedPayment,
  list: readonly SanctionsEntry[] = SAMPLE_SANCTIONS_LIST,
): ScreeningResult {
  const matches = [
    ...screenParty(payment.debtor, PartyRole.Debtor, list),
    ...screenParty(payment.creditor, PartyRole.Creditor, list),
  ]
  return matches.reduce<ScreeningResult>(
    (best, match) => (best.type === ScreeningResultType.ScreeningClear || match.score > best.score ? match : best),
    CLEAR,
  )
}

/**
 * Similarity of two names after normalization, ignoring word order. Symmetric, from 0 to 1.
 * Names are compared up to `MAX_COMPARED_NAME_LENGTH` characters. A name with nothing left after
 * normalization (empty or punctuation only) is similar to nothing, so 0.
 */
export function nameSimilarity(a: string, b: string): number {
  const normalizedA = normalizeName(a).slice(0, MAX_COMPARED_NAME_LENGTH)
  const normalizedB = normalizeName(b).slice(0, MAX_COMPARED_NAME_LENGTH)
  if (normalizedA.length === 0 || normalizedB.length === 0) return 0

  return Math.max(jaroWinkler(normalizedA, normalizedB), jaroWinkler(sortTokens(normalizedA), sortTokens(normalizedB)))
}

function screenParty(party: Party, role: PartyRole, list: readonly SanctionsEntry[]): ScreeningMatch[] {
  return list.flatMap((entry) => [...matchWallet(party, role, entry), ...matchName(party, role, entry)])
}

function matchWallet(party: Party, role: PartyRole, entry: SanctionsEntry): ScreeningMatch[] {
  // Case-insensitive: right for hex (EVM) addresses; for case-sensitive formats it can only add false positives.
  const account = party.account.trim().toLowerCase()
  const listed = entry.walletAddresses.find((address) => address.toLowerCase() === account)
  if (listed === undefined) return []

  return [
    {
      type: ScreeningResultType.ScreeningMatch,
      party: role,
      basis: MatchBasis.WalletAddress,
      entry,
      matchedOn: listed,
      score: EXACT_MATCH_SCORE,
    },
  ]
}

function matchName(party: Party, role: PartyRole, entry: SanctionsEntry): ScreeningMatch[] {
  const scored = [entry.name, ...entry.aliases].map((listedName) => ({
    listedName,
    score: nameSimilarity(party.name, listedName),
  }))

  const best = scored.reduce((a, b) => (b.score > a.score ? b : a))
  if (best.score < SANCTIONS_MATCH_THRESHOLD) return []

  return [
    {
      type: ScreeningResultType.ScreeningMatch,
      party: role,
      basis: MatchBasis.Name,
      entry,
      matchedOn: best.listedName,
      score: best.score,
    },
  ]
}
