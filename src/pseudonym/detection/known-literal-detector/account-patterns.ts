import { foldText, NON_ALPHANUMERIC_ALL } from '../text-folding/text-folding'
import { GAP } from '../span-search'

/** Shortest account number matched literally, so a short code does not redact unrelated text. */
const ACCOUNT_LITERAL_MIN_LENGTH = 4

/** Longest account number matched literally. A longer value is found by the generic detectors, which match whole runs. */
const ACCOUNT_LITERAL_MAX_LENGTH = 64

const ALNUM_BEFORE = '(?<![a-z0-9])'

const ALNUM_AFTER = '(?![a-z0-9])'

/** The account with any separators between its characters, in any case. */
export function accountPatterns(account: string): readonly RegExp[] {
  const compact = foldText(account).folded.replace(NON_ALPHANUMERIC_ALL, '')

  if (compact.length < ACCOUNT_LITERAL_MIN_LENGTH || compact.length > ACCOUNT_LITERAL_MAX_LENGTH) return []

  const source = [...compact].join(GAP)

  return [new RegExp(`${ALNUM_BEFORE}${source}${ALNUM_AFTER}`, 'gu')]
}
