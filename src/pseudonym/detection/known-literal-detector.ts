import { foldText, NON_ALPHANUMERIC_ALL } from './text-folding'
import { findAll, GAP } from './span-search'
import { entryKey, TokenKind } from '../token-format'

import type { FoldedSpan } from './span-search'

/** A run is two or more consecutive words of a name. */
const MIN_RUN_WORDS = 2
/** Runs of characters that are neither letters nor digits, which separate the words of a name. */
const WORD_SEPARATORS = /[^\p{L}\p{N}]+/u
const UMLAUT_A = /ä/g
const UMLAUT_O = /ö/g
const UMLAUT_U = /ü/g
/** An umlaut written out as a vowel plus `e` (`ue`), captured without the `e`. */
const SPELLED_OUT_UMLAUT = /([aou])e/g
/** Characters with a meaning in a regular expression, escaped to match literally. */
const REGEXP_SPECIAL_CHARACTERS = /[.*+?^${}()|[\]\\]/g
/** Words of a known name shorter than this are not matched alone, so common short words are not redacted. */
const NAME_WORD_MIN_LENGTH = 3
/** Shortest account number matched literally, so a short code does not redact unrelated text. */
const ACCOUNT_LITERAL_MIN_LENGTH = 4
/** Longest account number matched literally. A longer value is found by the generic detectors, which match whole runs. */
const ACCOUNT_LITERAL_MAX_LENGTH = 64

const LETTER_BEFORE = '(?<!\\p{L})'
const LETTER_AFTER = '(?!\\p{L})'
const ALNUM_BEFORE = '(?<![a-z0-9])'
const ALNUM_AFTER = '(?![a-z0-9])'
const NAME_WORD_SEPARATOR = "[\\s.,'\\-]*"
/** A name followed by `s` is a genitive (`Annas`, `Anna's`). */
const NAME_GENITIVE = 's?'

/** A value known from the evidence bundle that is searched for in free text. */
export interface KnownLiteral {
  readonly kind: TokenKind
  readonly value: string
}

function nameWords(folded: string): readonly string[] {
  return folded.split(WORD_SEPARATORS).filter((word) => word !== '')
}

function spellOutUmlauts(name: string): string {
  return name.toLowerCase().replace(UMLAUT_A, 'ae').replace(UMLAUT_O, 'oe').replace(UMLAUT_U, 'ue')
}

function escapeRegExp(text: string): string {
  return text.replace(REGEXP_SPECIAL_CHARACTERS, '\\$&')
}

/** A name matches with an umlaut written as `ue` or as plain `u`, so `Müller`, `Mueller` and `Muller` are one name. */
function wordVariants(word: string, spelledOut: string): string {
  const collapsed = word.replace(SPELLED_OUT_UMLAUT, '$1')
  return `(?:${[...new Set([word, collapsed, spelledOut])].map(escapeRegExp).join('|')})`
}

/** Every run of two or more consecutive words, so a name is found without its first or last part. */
function wordRuns(variants: readonly string[]): readonly string[] {
  const runs: string[] = []

  for (let start = 0; start < variants.length; start++) {
    for (let end = start + MIN_RUN_WORDS; end <= variants.length; end++) {
      runs.push(variants.slice(start, end).join(NAME_WORD_SEPARATOR))
    }
  }

  return variants.length === 1 ? variants : runs
}

/** The whole name (any separators, or none) and each word of it that is long enough. */
function namePatterns(name: string): readonly RegExp[] {
  const words = nameWords(foldText(name).folded)

  if (words.length === 0) return []

  const spelledOut = nameWords(foldText(spellOutUmlauts(name)).folded)
  const variants = words.map((word, i) => wordVariants(word, spelledOut[i] ?? word))
  const single = variants.filter((_variant, i) => (words[i] ?? '').length >= NAME_WORD_MIN_LENGTH)

  return [...wordRuns(variants), ...single].map(
    (source) => new RegExp(`${LETTER_BEFORE}${source}${NAME_GENITIVE}${LETTER_AFTER}`, 'gu'),
  )
}

/** The account with any separators between its characters, in any case. */
function accountPatterns(account: string): readonly RegExp[] {
  const compact = foldText(account).folded.replace(NON_ALPHANUMERIC_ALL, '')

  if (compact.length < ACCOUNT_LITERAL_MIN_LENGTH || compact.length > ACCOUNT_LITERAL_MAX_LENGTH) return []

  const source = [...compact].join(GAP)

  return [new RegExp(`${ALNUM_BEFORE}${source}${ALNUM_AFTER}`, 'gu')]
}

/** Finds a known name or account in the folded text, in any spelling the patterns allow. */
export function findKnown(folded: string, literal: KnownLiteral): readonly FoldedSpan[] {
  const key = entryKey(literal.kind, literal.value)
  const patterns = literal.kind === TokenKind.Name ? namePatterns(literal.value) : accountPatterns(literal.value)

  return patterns.flatMap((pattern) => findAll(folded, pattern, literal.kind).map((span) => ({ ...span, key })))
}
