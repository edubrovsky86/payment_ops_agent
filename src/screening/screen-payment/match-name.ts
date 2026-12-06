import { jaroWinkler } from '../jaro-winkler'
import { normalizeName, sortTokens } from '../normalize-name'
import type { PartyRole } from '../../../contract/cases/screening-match.types'
import { MatchBasis } from '../../../contract/cases/screening-match.types'
import type { ScreeningMatch } from './screening-result.types'
import { ScreeningResultType } from './screening-result.types'

import type { Party } from '../../../contract/rails/rail-types'
import type { SanctionsEntry } from '../sanctions-list.consts'

/**
 * Minimum Jaro-Winkler similarity of two normalized names that counts as a sanctions match.
 * Prefer false positives: a missed match is the expensive mistake, a false alarm only costs a compliance review.
 * 0.85 is meant to catch one or two character typos and common transliteration variants of a name while
 * leaving unrelated names clear; to be verified against the T1.6 eval fixtures.
 *
 * Known limit: only Latin letters are matched. Non-Latin scripts (Cyrillic, CJK, Arabic) are not
 * transliterated, so a name in its original script never matches a Latin-script list entry (false negative).
 */
export const SANCTIONS_MATCH_THRESHOLD = 0.85

/** Longest normalized name compared, in characters. Bounds the quadratic cost of a match on hostile input. */
export const MAX_COMPARED_NAME_LENGTH = 200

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

export function matchName(party: Party, role: PartyRole, entry: SanctionsEntry): ScreeningMatch[] {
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
