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

/** Jaro similarity below which the Winkler prefix bonus is not applied (the usual Winkler cut-off). */
export const WINKLER_BOOST_THRESHOLD = 0.7

/** Weight of each shared prefix character in the Winkler bonus (standard value, must stay at or below 0.25). */
export const WINKLER_PREFIX_SCALE = 0.1

/** Longest common prefix that earns a Winkler bonus (standard value). */
export const WINKLER_MAX_PREFIX = 4

/** Similarity of two identical strings, and the score of an exact wallet address match. */
export const EXACT_MATCH_SCORE = 1

/** Which side of the payment a screened party is. */
export const PartyRole = {
  Debtor: 'debtor',
  Creditor: 'creditor',
} as const
export type PartyRole = (typeof PartyRole)[keyof typeof PartyRole]

/** What kind of party a list entry describes. */
export const SanctionsEntryKind = {
  Individual: 'individual',
  Entity: 'entity',
} as const
export type SanctionsEntryKind = (typeof SanctionsEntryKind)[keyof typeof SanctionsEntryKind]

/** What a party was matched on. */
export const MatchBasis = {
  Name: 'name',
  WalletAddress: 'walletAddress',
} as const
export type MatchBasis = (typeof MatchBasis)[keyof typeof MatchBasis]

/** Longest normalized name compared, in characters. Bounds the quadratic cost of a match on hostile input. */
export const MAX_COMPARED_NAME_LENGTH = 200
