import {
  ACCOUNT_LITERAL_MIN_LENGTH,
  CARD_MIN_DIGITS,
  IBAN_LENGTH_BY_COUNTRY,
  IBAN_LETTER_ASCII_OFFSET,
  IBAN_MAX_LENGTH,
  IBAN_MIN_LENGTH,
  IBAN_MODULUS,
  IBAN_PREFIX_LENGTH,
  NAME_WORD_MIN_LENGTH,
  TokenKind,
} from './constants'
import { foldText } from './fold'
import { entryKey } from './token'
import type { FoldedText } from './fold'

/** Characters allowed between the groups of an IBAN or card number: space, NBSP (folded to space), dot, hyphen. */
const SEPARATOR = '[\\s.\\-]{0,2}'
const IBAN_TAIL_MIN = IBAN_MIN_LENGTH - IBAN_PREFIX_LENGTH
const IBAN_TAIL_MAX = IBAN_MAX_LENGTH - IBAN_PREFIX_LENGTH
const IBAN_CANDIDATE = new RegExp(
  `(?<![a-z0-9])[a-z]{2}(?:${SEPARATOR}\\d){2}(?:${SEPARATOR}[a-z0-9]){${IBAN_TAIL_MIN},${IBAN_TAIL_MAX}}`,
  'g',
)
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/g
const WALLET = /(?<![a-z0-9])0x[0-9a-f]{40}(?![a-z0-9])/g
const CARD_CANDIDATE = new RegExp(`(?<!\\d)\\d(?:${SEPARATOR}\\d){${CARD_MIN_DIGITS - 1},}`, 'g')
const LETTER_BEFORE = '(?<!\\p{L})'
const LETTER_AFTER = '(?!\\p{L})'
const ALNUM_BEFORE = '(?<![a-z0-9])'
const ALNUM_AFTER = '(?![a-z0-9])'
const NAME_WORD_SEPARATOR = '[\\s.,\\-]*'

/** A piece of text that is personal data, in offsets of the original text. `end` is exclusive. */
export interface DetectedSpan {
  readonly start: number
  readonly end: number
  readonly kind: TokenKind
  /** `entryKey` of the value: the lookup key in the token map. */
  readonly key: string
}

/** A value known from the evidence bundle that is searched for in free text. */
export interface KnownLiteral {
  readonly kind: TokenKind
  readonly value: string
}

/**
 * Finds personal data in free text, whatever its spelling: case, accents, lookalike letters, NBSP and separators
 * are folded away before matching. Looks for IBANs (mod-97), emails, wallet addresses, card numbers (any run of 13
 * or more digits), and the names and accounts the case already holds. Overlapping hits are merged into one span
 * so no fragment is left behind.
 * @param text - free text
 * @param known - names and account numbers of the case
 * @returns the hits in text order, without overlaps
 */
export function detectSpans(text: string, known: readonly KnownLiteral[]): readonly DetectedSpan[] {
  const view = foldText(text)
  const found = [
    ...findIbans(view.folded),
    ...findAll(view.folded, EMAIL, TokenKind.Email),
    ...findAll(view.folded, WALLET, TokenKind.Wallet),
    ...findAll(view.folded, CARD_CANDIDATE, TokenKind.Card),
    ...known.flatMap((literal) => findKnown(view.folded, literal)),
  ]
  const sorted = [...found].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
  return merge(sorted).map((span) => toOriginal(span, view))
}

/**
 * Tells whether an account string is an IBAN with valid check digits.
 * @param account - the account as written
 * @returns true for a valid IBAN, with or without separators, in any case
 */
export function isValidIban(account: string): boolean {
  const compact = foldText(account).folded.replace(/[^a-z0-9]/g, '')
  if (compact.length < IBAN_MIN_LENGTH || compact.length > IBAN_MAX_LENGTH) return false
  if (!/^[a-z]{2}\d{2}[a-z0-9]+$/.test(compact)) return false
  const rearranged = compact.slice(IBAN_PREFIX_LENGTH) + compact.slice(0, IBAN_PREFIX_LENGTH)
  const digits = [...rearranged]
    .map((char) => (/\d/.test(char) ? char : String(char.toUpperCase().charCodeAt(0) - IBAN_LETTER_ASCII_OFFSET)))
    .join('')
  return BigInt(digits) % IBAN_MODULUS === 1n
}

/**
 * Tells whether an account string is an EVM wallet address.
 * @param account - the account as written
 * @returns true for `0x` (any case) and 40 hex digits
 */
export function isWalletAddress(account: string): boolean {
  return /^0x[0-9a-f]{40}$/.test(foldText(account).folded)
}

interface FoldedSpan {
  readonly start: number
  readonly end: number
  readonly kind: TokenKind
  readonly key: string
}

function findIbans(folded: string): readonly FoldedSpan[] {
  const spans: FoldedSpan[] = []
  const pattern = new RegExp(IBAN_CANDIDATE)
  for (let match = pattern.exec(folded); match; match = pattern.exec(folded)) {
    const end = longestValidIbanEnd(match[0])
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
 * The candidate may swallow the words after the IBAN. For a known country the IBAN has a fixed length, and it is
 * redacted even when its check digits are wrong (a typo is still an account number). For another country the
 * longest prefix that ends at a separator and passes mod-97 is taken.
 */
function longestValidIbanEnd(candidate: string): number | undefined {
  const length = IBAN_LENGTH_BY_COUNTRY.get(candidate.slice(0, 2))
  return length === undefined ? longestPassingEnd(candidate) : endAfterCharacters(candidate, length)
}

function endAfterCharacters(candidate: string, count: number): number | undefined {
  let seen = 0
  for (let i = 0; i < candidate.length; i++) {
    if (/[a-z0-9]/.test(candidate.charAt(i))) seen++
    if (seen === count) return i + 1
  }
  return undefined
}

function longestPassingEnd(candidate: string): number | undefined {
  for (let end = candidate.length; end >= IBAN_MIN_LENGTH; end--) {
    const atBoundary = end === candidate.length || /[\s.-]/.test(candidate.charAt(end))
    if (atBoundary && /[a-z0-9]/.test(candidate.charAt(end - 1)) && isValidIban(candidate.slice(0, end))) return end
  }
  return undefined
}

function findAll(folded: string, pattern: RegExp, kind: TokenKind): readonly FoldedSpan[] {
  return [...folded.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
    key: entryKey(kind, match[0]),
  }))
}

function findKnown(folded: string, literal: KnownLiteral): readonly FoldedSpan[] {
  const key = entryKey(literal.kind, literal.value)
  const patterns = literal.kind === TokenKind.Name ? namePatterns(literal.value) : accountPatterns(literal.value)
  return patterns.flatMap((pattern) => findAll(folded, pattern, literal.kind).map((span) => ({ ...span, key })))
}

/** The whole name (any separators, or none) and each word of it that is long enough. */
function namePatterns(name: string): readonly RegExp[] {
  const words = foldText(name)
    .folded.split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
  if (words.length === 0) return []
  const whole = words.map(escapeRegExp).join(NAME_WORD_SEPARATOR)
  const single = words.filter((word) => word.length >= NAME_WORD_MIN_LENGTH).map(escapeRegExp)
  return [whole, ...single].map((source) => new RegExp(`${LETTER_BEFORE}${source}${LETTER_AFTER}`, 'gu'))
}

/** The account with any separators between its characters, in any case. */
function accountPatterns(account: string): readonly RegExp[] {
  const compact = foldText(account).folded.replace(/[^a-z0-9]/g, '')
  if (compact.length < ACCOUNT_LITERAL_MIN_LENGTH) return []
  const source = [...compact].join(SEPARATOR)
  return [new RegExp(`${ALNUM_BEFORE}${source}${ALNUM_AFTER}`, 'g')]
}

function merge(sorted: readonly FoldedSpan[]): readonly FoldedSpan[] {
  const merged: FoldedSpan[] = []
  for (const span of sorted) {
    const last = merged.at(-1)
    if (last && span.start < last.end) {
      merged[merged.length - 1] = {
        start: last.start,
        end: Math.max(last.end, span.end),
        kind: last.kind,
        key: last.key,
      }
    } else {
      merged.push(span)
    }
  }
  return merged
}

function toOriginal(span: FoldedSpan, view: FoldedText): DetectedSpan {
  const start = view.starts[span.start]
  const end = view.ends[span.end - 1]
  if (start === undefined || end === undefined) throw new Error('Span outside the folded text')
  return { start, end, kind: span.kind, key: span.key }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
