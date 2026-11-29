import {
  CARD_MAX_DIGITS,
  CARD_MIN_DIGITS,
  IBAN_MAX_LENGTH,
  IBAN_MIN_LENGTH,
  IBAN_MODULUS,
  TokenKind,
} from './constants'

const IBAN_CANDIDATE = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
const WALLET = /\b0x[0-9a-fA-F]{40}\b/g
const CARD_CANDIDATE = /\d(?:[ -]?\d){12,30}/g
const NAME_BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}])'
const NAME_BOUNDARY_AFTER = '(?![\\p{L}\\p{N}])'

/** A piece of text that is personal data. `end` is exclusive. */
export interface DetectedSpan {
  readonly start: number
  readonly end: number
  readonly kind: TokenKind
}

/** A value known from the evidence bundle that is searched for literally in free text. */
export interface KnownLiteral {
  readonly kind: TokenKind
  readonly value: string
}

/**
 * Finds IBANs (mod-97), emails, wallet addresses, card numbers (Luhn) and the known values in free text.
 * Overlapping hits are resolved: the earliest wins, then the longest.
 * @param text - free text
 * @param known - names and account numbers of the case
 * @returns the hits in text order, without overlaps
 */
export function detectSpans(text: string, known: readonly KnownLiteral[]): readonly DetectedSpan[] {
  const candidates = [
    ...findIbans(text),
    ...findAll(text, EMAIL, TokenKind.Email),
    ...findAll(text, WALLET, TokenKind.Wallet),
    ...findCards(text),
    ...findKnown(text, known),
  ].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
  return dropOverlaps(candidates)
}

/**
 * Tells whether an account string is an IBAN with valid check digits.
 * @param account - the account as written
 * @returns true for a valid IBAN, with or without spaces
 */
export function isValidIban(account: string): boolean {
  const compact = account.replace(/\s+/g, '').toUpperCase()
  if (compact.length < IBAN_MIN_LENGTH || compact.length > IBAN_MAX_LENGTH) return false
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false
  const rearranged = compact.slice(4) + compact.slice(0, 4)
  const digits = [...rearranged].map((char) => (/\d/.test(char) ? char : String(char.charCodeAt(0) - 55))).join('')
  return BigInt(digits) % IBAN_MODULUS === 1n
}

/**
 * Tells whether an account string is an EVM wallet address.
 * @param account - the account as written
 * @returns true for `0x` and 40 hex digits
 */
export function isWalletAddress(account: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(account)
}

function findIbans(text: string): readonly DetectedSpan[] {
  const spans: DetectedSpan[] = []
  for (const match of text.matchAll(IBAN_CANDIDATE)) {
    const span = longestValidIban(match[0], match.index)
    if (span) spans.push(span)
  }
  return spans
}

/** The candidate may swallow the words after the IBAN, so shorter prefixes are tried. */
function longestValidIban(candidate: string, offset: number): DetectedSpan | undefined {
  for (let end = candidate.length; end >= IBAN_MIN_LENGTH; end--) {
    const prefix = candidate.slice(0, end)
    if (isValidIban(prefix) && !prefix.endsWith(' ')) {
      return { start: offset, end: offset + end, kind: TokenKind.Iban }
    }
  }
  return undefined
}

function findCards(text: string): readonly DetectedSpan[] {
  const spans: DetectedSpan[] = []
  for (const match of text.matchAll(CARD_CANDIDATE)) {
    spans.push(...cardsWithin(match[0], match.index))
  }
  return spans
}

/** A candidate may start or end with digits of a neighbouring number, so every start is tried. */
function cardsWithin(candidate: string, offset: number): readonly DetectedSpan[] {
  const spans: DetectedSpan[] = []
  for (let start = 0; start < candidate.length; start++) {
    if (!/\d/.test(candidate.charAt(start))) continue
    const end = longestLuhnEnd(candidate, start)
    if (end !== undefined) spans.push({ start: offset + start, end: offset + end, kind: TokenKind.Card })
  }
  return spans
}

function longestLuhnEnd(candidate: string, start: number): number | undefined {
  for (let end = candidate.length; end > start; end--) {
    if (!/\d/.test(candidate.charAt(end - 1))) continue
    const digits = candidate.slice(start, end).replace(/\D/g, '')
    if (digits.length < CARD_MIN_DIGITS) return undefined
    if (digits.length <= CARD_MAX_DIGITS && passesLuhn(digits)) return end
  }
  return undefined
}

function passesLuhn(digits: string): boolean {
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i])
    if (double) digit = digit > 4 ? digit * 2 - 9 : digit * 2
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

function findKnown(text: string, known: readonly KnownLiteral[]): readonly DetectedSpan[] {
  return known.flatMap(({ kind, value }) => {
    const words = value.trim().split(/\s+/).map(escapeRegExp).join('\\s+')
    if (words === '') return []
    const pattern = new RegExp(`${NAME_BOUNDARY_BEFORE}${words}${NAME_BOUNDARY_AFTER}`, 'giu')
    return findAll(text, pattern, kind)
  })
}

function findAll(text: string, pattern: RegExp, kind: TokenKind): readonly DetectedSpan[] {
  return [...text.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
  }))
}

function dropOverlaps(sorted: readonly DetectedSpan[]): readonly DetectedSpan[] {
  const kept: DetectedSpan[] = []
  let lastEnd = 0
  for (const span of sorted) {
    if (span.start < lastEnd) continue
    kept.push(span)
    lastEnd = span.end
  }
  return kept
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
