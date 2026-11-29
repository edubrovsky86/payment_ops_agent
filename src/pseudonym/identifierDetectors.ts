import { UnreachableError } from '../errors'
import {
  ACCOUNT_LITERAL_MAX_LENGTH,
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
} from './pseudonymConstants'
import { foldText } from './textFolding'
import { entryKey } from './tokenFormat'
import type { FoldedText } from './textFolding'

/** Up to three characters that are not letters or digits between the characters of an account or card number. */
const GAP = '[^\\p{L}\\p{N}]{0,3}'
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

/** Longest card number, in digits, matched as one unit. A longer run is redacted in pieces. */
const CARD_MAX_DIGITS = 40
const CARD_CANDIDATE = new RegExp(`(?<!\\d)\\d(?:${GAP}\\d){${CARD_MIN_DIGITS - 1},${CARD_MAX_DIGITS - 1}}`, 'gu')

/** RFC 5321 limits: 64 characters before the `@`, 63 per domain label. */
const EMAIL_LOCAL_MAX = 64
const EMAIL_LABEL_MAX = 63
const EMAIL_LABELS_MAX = 8
const EMAIL_TLD_MAX = 24
const EMAIL_LOCAL_CHARS = "[a-z0-9._%+'!#$&*/=?^`{|}~-]"
const EMAIL = new RegExp(
  `${EMAIL_LOCAL_CHARS}{1,${EMAIL_LOCAL_MAX}}@[a-z0-9-]{1,${EMAIL_LABEL_MAX}}` +
    `(?:\\.[a-z0-9-]{1,${EMAIL_LABEL_MAX}}){0,${EMAIL_LABELS_MAX}}\\.[a-z]{2,${EMAIL_TLD_MAX}}`,
  'g',
)

/** An EVM address with or without `0x`, plus any letters or digits stuck to it. */
const EVM_ADDRESS_LENGTH = 40
const EVM_WALLET = new RegExp(`(?<![a-z0-9])(?:0x)?[0-9a-f]{${EVM_ADDRESS_LENGTH}}[a-z0-9]*`, 'g')
/** Bech32 addresses (Bitcoin, Litecoin, Cosmos chains and others): human-readable part, `1`, then data. */
const BECH32_PREFIX_LIST = [
  'bc',
  'tb',
  'ltc',
  'cosmos',
  'osmo',
  'bnb',
  'addr',
  'cro',
  'terra',
  'kava',
  'juno',
  'sei',
  'inj',
  'one',
]
const BECH32_PREFIXES = BECH32_PREFIX_LIST.join('|')
const BECH32_DATA_MIN = 20
const BECH32_DATA_MAX = 100
const BECH32_WALLET = new RegExp(
  `(?<![a-z0-9])(?:${BECH32_PREFIXES})1[a-z0-9]{${BECH32_DATA_MIN},${BECH32_DATA_MAX}}[a-z0-9]*`,
  'g',
)
/** Base58 addresses: Bitcoin legacy (`1`, `3`), Tron (`T`, 34 characters), XRP (`r`). Case is already folded away. */
const BASE58_WALLET = /(?<![a-z0-9])(?:[13][a-z0-9]{25,34}|t[a-z0-9]{33}|r[a-z0-9]{24,34})(?![a-z0-9])/g

/** Safety net: a long run of letters and digits with at least one digit is an identifier of some kind. */
const LONG_IDENTIFIER_MIN = 20
/** A second group after a separator belongs to a long identifier when it is this long and holds a digit. */
const LONG_IDENTIFIER_TAIL_MIN = 8
/** How far after a long run the continuation is looked for. */
const LONG_IDENTIFIER_TAIL_SCAN = 64
const LONG_IDENTIFIER = new RegExp(`(?<![a-z0-9])[a-z0-9]{${LONG_IDENTIFIER_MIN},}`, 'g')
const LONG_IDENTIFIER_TAIL = new RegExp(
  `^${GAP}(?=[a-z0-9]{${LONG_IDENTIFIER_TAIL_MIN},}(?![a-z0-9]))(?=[a-z0-9]*\\d)[a-z0-9]+`,
  'u',
)

/** Wallets written in groups of equal size (`bc1qar 0srrr7 ...`): size range of a group and its smallest total. */
const GROUP_MIN_LENGTH = 4
const GROUP_MAX_LENGTH = 12
/** A run may start with a group without digits only when it is too long to be a common word. */
const WORDLIKE_GROUP_MAX = 6
const TAIL_WITHOUT_DIGIT_MAX = 2
const GROUPED_IDENTIFIER_MIN = 20
const GROUPED_RUN_MIN_GROUPS = 3
const ALNUM_GROUP = /[a-z0-9]+/g
const GROUP_GAP = /^[^\p{L}\p{N}]{1,3}$/u

const LETTER_BEFORE = '(?<!\\p{L})'
const LETTER_AFTER = '(?!\\p{L})'
const ALNUM_BEFORE = '(?<![a-z0-9])'
const ALNUM_AFTER = '(?![a-z0-9])'
const NAME_WORD_SEPARATOR = "[\\s.,'\\-]*"
/** A name followed by `s` is a genitive (`Annas`, `Anna's`). */
const NAME_GENITIVE = 's?'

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
 * Finds personal data in free text, whatever its spelling: case, accents, lookalike letters, Unicode dashes and
 * digits, NBSP and separators are folded away before matching. Looks for IBANs, emails, wallet addresses of
 * several chains, card numbers (any run of 13 or more digits), the names and accounts the case already holds, and
 * as a safety net any long run of letters and digits. Overlapping hits are merged into one span so no fragment is
 * left behind.
 * @param text - free text
 * @param known - names and account numbers of the case
 * @returns the hits in text order, without overlaps
 */
export function detectSpans(text: string, known: readonly KnownLiteral[]): readonly DetectedSpan[] {
  const view = foldText(text)
  const specific = [
    ...findIbans(view.folded),
    ...findAll(view.folded, EMAIL, TokenKind.Email),
    ...findAll(view.folded, EVM_WALLET, TokenKind.Wallet),
    ...findAll(view.folded, BECH32_WALLET, TokenKind.Wallet),
    ...findAll(view.folded, BASE58_WALLET, TokenKind.Wallet).filter((span) => hasLetterAndDigit(view.folded, span)),
    ...findAll(view.folded, CARD_CANDIDATE, TokenKind.Card),
    ...known.flatMap((literal) => findKnown(view.folded, literal)),
    ...findGroupedIdentifiers(view.folded),
  ]
  const found = [...specific, ...findLongIdentifiers(view.folded, specific)]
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
    const stuck = match.index > 0 && /[a-z0-9]/.test(folded.charAt(match.index - 1))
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
  const length = IBAN_LENGTH_BY_COUNTRY.get(candidate.slice(0, 2))
  return length === undefined ? undefined : endAfterCharacters(candidate, length)
}

function ibanEnd(candidate: string): number | undefined {
  const length = IBAN_LENGTH_BY_COUNTRY.get(candidate.slice(0, 2))
  const end = length === undefined ? longestPassingEnd(candidate) : endAfterCharacters(candidate, length)
  return end ?? runEnd(candidate)
}

/** The IBAN ends where the expected number of characters is reached, if a group (not a word) ends there. */
function endAfterCharacters(candidate: string, count: number): number | undefined {
  let seen = 0
  for (let i = 0; i < candidate.length; i++) {
    if (/[a-z0-9]/.test(candidate.charAt(i))) seen++
    if (seen === count) return /[a-z0-9]/.test(candidate.charAt(i + 1)) ? undefined : i + 1
  }
  return undefined
}

function longestPassingEnd(candidate: string): number | undefined {
  for (let end = candidate.length; end >= IBAN_MIN_LENGTH; end--) {
    const atBoundary = end === candidate.length || /[^a-z0-9]/.test(candidate.charAt(end))
    if (atBoundary && /[a-z0-9]/.test(candidate.charAt(end - 1)) && isValidIban(candidate.slice(0, end))) return end
  }
  return undefined
}

/** A run that starts like an IBAN (two letters, two digits) but has the wrong length is redacted as a whole. */
function runEnd(candidate: string): number | undefined {
  if (!IBAN_START.test(candidate)) return undefined
  return IBAN_LOOKING_RUN.exec(candidate)?.[0].length
}

function findAll(folded: string, pattern: RegExp, kind: TokenKind): readonly FoldedSpan[] {
  return [...folded.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
    key: entryKey(kind, match[0]),
  }))
}

/** A long run with a digit that no other detector covers, with the next group when it looks like its continuation. */
function findLongIdentifiers(folded: string, specific: readonly FoldedSpan[]): readonly FoldedSpan[] {
  return findAll(folded, LONG_IDENTIFIER, TokenKind.Identifier)
    .filter((span) => /\d/.test(folded.slice(span.start, span.end)))
    .filter((span) => !specific.some((other) => other.start <= span.start && other.end >= span.end))
    .map((span) => {
      const tail = LONG_IDENTIFIER_TAIL.exec(folded.slice(span.end, span.end + LONG_IDENTIFIER_TAIL_SCAN))
      return tail ? { ...span, end: span.end + tail[0].length } : span
    })
}

interface Group {
  readonly start: number
  readonly end: number
}

/**
 * Finds a run of alphanumeric groups that are all the same size (the last may be shorter) with a digit and at
 * least 20 characters together: an address written in groups, separated by up to three non-alphanumeric characters.
 */
function findGroupedIdentifiers(folded: string): readonly FoldedSpan[] {
  const groups: readonly Group[] = [...folded.matchAll(ALNUM_GROUP)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }))
  const spans: FoldedSpan[] = []
  let i = 0
  while (i < groups.length) {
    const run = equalSizeRun(folded, groups, i)
    const first = groups[i]
    const last = groups[run.last]
    if (first && last && run.count >= GROUPED_RUN_MIN_GROUPS && run.chars >= GROUPED_IDENTIFIER_MIN) {
      const text = folded.slice(first.start, last.end)
      if (/\d/.test(text))
        spans.push({
          start: first.start,
          end: last.end,
          kind: TokenKind.Identifier,
          key: entryKey(TokenKind.Identifier, text),
        })
    }
    i = run.next
  }
  return spans
}

interface EqualSizeRun {
  readonly last: number
  readonly next: number
  readonly count: number
  readonly chars: number
}

function equalSizeRun(folded: string, groups: readonly Group[], from: number): EqualSizeRun {
  const size = lengthOf(groups, from)
  const first = groups[from]
  const text = folded.slice(first?.start, first?.end)
  const wordlike = size <= WORDLIKE_GROUP_MAX && !/\d/.test(text) && !BECH32_PREFIX_LIST.includes(text)
  if (size < GROUP_MIN_LENGTH || size > GROUP_MAX_LENGTH || wordlike)
    return { last: from, next: from + 1, count: 0, chars: 0 }
  let last = from
  while (isNextInGap(folded, groups, last) && lengthOf(groups, last + 1) === size) last++
  const next = last + 1
  const tailFits = isNextInGap(folded, groups, last) && isRunTail(folded, groups[next], size)
  const end = tailFits ? next : last
  const chars = groups.slice(from, end + 1).reduce((sum, g) => sum + g.end - g.start, 0)
  return { last: end, next: end + 1, count: end - from + 1, chars }
}

/** The last group of an address is shorter than the others. Without a digit it must be tiny, or it is a word. */
function isRunTail(folded: string, group: Group | undefined, size: number): boolean {
  if (!group) return false
  const length = group.end - group.start
  return length < size && (length <= TAIL_WITHOUT_DIGIT_MAX || /\d/.test(folded.slice(group.start, group.end)))
}

function lengthOf(groups: readonly Group[], index: number): number {
  const group = groups[index]
  return group ? group.end - group.start : 0
}

function isNextInGap(folded: string, groups: readonly Group[], index: number): boolean {
  const here = groups[index]
  const next = groups[index + 1]
  return here !== undefined && next !== undefined && GROUP_GAP.test(folded.slice(here.end, next.start))
}

function hasLetterAndDigit(folded: string, span: FoldedSpan): boolean {
  const text = folded.slice(span.start, span.end)
  return /\d/.test(text) && /[a-z]/.test(text)
}

function findKnown(folded: string, literal: KnownLiteral): readonly FoldedSpan[] {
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
  if (start === undefined || end === undefined) throw new UnreachableError('Span outside the folded text')
  return { start, end, kind: span.kind, key: span.key }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
