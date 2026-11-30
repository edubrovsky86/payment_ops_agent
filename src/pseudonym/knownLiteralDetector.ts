import { foldText } from './textFolding'
import { findAll, GAP } from './spanSearch'
import { entryKey } from './tokenFormat'
import { TokenKind } from './tokenKind'
import type { FoldedSpan } from './spanSearch'
import type { KnownLiteral } from './detectedSpan'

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

/** Finds a known name or account in the folded text, in any spelling the patterns allow. */
export function findKnown(folded: string, literal: KnownLiteral): readonly FoldedSpan[] {
  const key = entryKey(literal.kind, literal.value)
  const patterns = literal.kind === TokenKind.Name ? namePatterns(literal.value) : accountPatterns(literal.value)

  return patterns.flatMap((pattern) => findAll(folded, pattern, literal.kind).map((span) => ({ ...span, key })))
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

/** Every run of two or more consecutive words, so a name is found without its first or last part. */
function wordRuns(variants: readonly string[]): readonly string[] {
  const runs: string[] = []

  for (let start = 0; start < variants.length; start++) {
    for (let end = start + 2; end <= variants.length; end++) {
      runs.push(variants.slice(start, end).join(NAME_WORD_SEPARATOR))
    }
  }

  return variants.length === 1 ? variants : runs
}

function nameWords(folded: string): readonly string[] {
  return folded.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
}

function spellOutUmlauts(name: string): string {
  return name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
}

/** A name matches with an umlaut written as `ue` or as plain `u`, so `Müller`, `Mueller` and `Muller` are one name. */
function wordVariants(word: string, spelledOut: string): string {
  const collapsed = word.replace(/([aou])e/g, '$1')
  return `(?:${[...new Set([word, collapsed, spelledOut])].map(escapeRegExp).join('|')})`
}

/** The account with any separators between its characters, in any case. */
function accountPatterns(account: string): readonly RegExp[] {
  const compact = foldText(account).folded.replace(/[^a-z0-9]/g, '')

  if (compact.length < ACCOUNT_LITERAL_MIN_LENGTH || compact.length > ACCOUNT_LITERAL_MAX_LENGTH) return []

  const source = [...compact].join(GAP)

  return [new RegExp(`${ALNUM_BEFORE}${source}${ALNUM_AFTER}`, 'gu')]
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
