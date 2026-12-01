import {
  IBAN_LENGTH_BY_COUNTRY,
  IBAN_MAX_LENGTH,
  IBAN_MIN_LENGTH,
  IBAN_PREFIX_LENGTH,
  isValidIban,
} from './ibanValidation'
import { GAP } from './spanSearch'
import { entryKey } from './tokenFormat'
import { TokenKind } from './tokenKind'
import { ALPHANUMERIC, NON_ALPHANUMERIC } from './characterPatterns'

import type { FoldedSpan } from './spanSearch'

/** An IBAN starts with a two-letter country code. */
const COUNTRY_CODE_LENGTH = 2
const IBAN_TAIL_MIN = IBAN_MIN_LENGTH - IBAN_PREFIX_LENGTH
const IBAN_TAIL_MAX = IBAN_MAX_LENGTH - IBAN_PREFIX_LENGTH
/** Check digits may be written with the letters `l`, `i` or `o` for 1, 1 and 0, but at least one must be a digit. */
const LOOKALIKE = '[lio]'
const IBAN_CANDIDATE = new RegExp(
  `[a-z]{2}(?:\\d${GAP}[\\dlio]|${LOOKALIKE}${GAP}\\d)(?:${GAP}[a-z0-9]){${IBAN_TAIL_MIN},${IBAN_TAIL_MAX}}`,
  'gu',
)
/** A run that started like an IBAN but has the wrong length: its first group and the groups that hold a digit. */
const IBAN_LOOKING_RUN = new RegExp(`^[a-z0-9]+(?:${GAP}(?=[a-z]{0,3}\\d)[a-z0-9]{1,4}(?![a-z0-9]))*`, 'u')

const IBAN_START = /^[a-z]{2}\d{2}/

/** Finds the IBANs in the folded text, whatever their country, separators or check digits. */
export function findIbans(folded: string): readonly FoldedSpan[] {
  const spans: FoldedSpan[] = []
  const pattern = new RegExp(IBAN_CANDIDATE)

  for (let match = pattern.exec(folded); match; match = pattern.exec(folded)) {
    const stuck = match.index > 0 && ALPHANUMERIC.test(folded.charAt(match.index - 1))
    const end = stuck ? registeredIbanEnd(match[0]) : ibanEnd(match[0])

    if (end === undefined) {
      pattern.lastIndex = match.index + 1
      continue
    }

    const kind = TokenKind.Iban

    spans.push({ start: match.index, end: match.index + end, kind, key: entryKey(kind, match[0].slice(0, end)) })
    pattern.lastIndex = match.index + end
  }

  return spans
}

/**
 * Where the IBAN in a candidate ends. A country with a known length is cut at that length, whatever the check
 * digits (a typo is still an account number). Other countries need mod-97. Anything else that started like an
 * IBAN is redacted as a whole run, so no prefix is left visible.
 */
/** An IBAN stuck to a letter or digit is only recognized for a country whose IBAN length is known. */
function registeredIbanEnd(candidate: string): number | undefined {
  const length = IBAN_LENGTH_BY_COUNTRY.get(candidate.slice(0, COUNTRY_CODE_LENGTH))
  return length === undefined ? undefined : endAfterCharacters(candidate, length)
}

function ibanEnd(candidate: string): number | undefined {
  const length = IBAN_LENGTH_BY_COUNTRY.get(candidate.slice(0, COUNTRY_CODE_LENGTH))
  const end = length === undefined ? longestPassingEnd(candidate) : endAfterCharacters(candidate, length)

  return end ?? runEnd(candidate)
}

/** The IBAN ends where the expected number of characters is reached, if a group (not a word) ends there. */
function endAfterCharacters(candidate: string, count: number): number | undefined {
  let seen = 0

  for (let i = 0; i < candidate.length; i++) {
    if (ALPHANUMERIC.test(candidate.charAt(i))) seen++
    if (seen === count) return ALPHANUMERIC.test(candidate.charAt(i + 1)) ? undefined : i + 1
  }

  return undefined
}

function longestPassingEnd(candidate: string): number | undefined {
  for (let end = candidate.length; end >= IBAN_MIN_LENGTH; end--) {
    const atBoundary = end === candidate.length || NON_ALPHANUMERIC.test(candidate.charAt(end))
    if (atBoundary && ALPHANUMERIC.test(candidate.charAt(end - 1)) && isValidIban(candidate.slice(0, end))) return end
  }

  return undefined
}

/** A run that starts like an IBAN (two letters, two digits) but has the wrong length is redacted as a whole. */
function runEnd(candidate: string): number | undefined {
  if (!IBAN_START.test(candidate)) return undefined
  return IBAN_LOOKING_RUN.exec(candidate)?.[0].length
}
