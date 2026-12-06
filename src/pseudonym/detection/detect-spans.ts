import { UnreachableError } from '../../../contract/errors/app.errors'
import { findIbans } from './iban-detector'
import { findGroupedIdentifiers } from './identifier-run-detector/find-grouped-identifiers'
import { findLongIdentifiers } from './identifier-run-detector/find-long-identifiers'
import { findKnown } from './known-literal-detector/known-literal-detector'
import { findAll, GAP } from './span-search'
import { DIGIT, foldText, LOWERCASE_LETTER } from './text-folding/text-folding'
import { TokenKind } from '../token-format'
import { BASE58_WALLET, BECH32_WALLET, EVM_WALLET } from '../wallet-address'

import type { KnownLiteral } from './known-literal-detector/known-literal-detector'
import type { FoldedSpan } from './span-search'
import type { FoldedText } from './text-folding/text-folding'

/**
 * A digit run of at least this many digits is treated as a card number (ISO/IEC 7812 numbers have 13 to 19
 * digits). A run that fails the Luhn check is still redacted: over-redacting costs the agent little, a leak costs a lot.
 */
const CARD_MIN_DIGITS = 13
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

/** A piece of text that is personal data, in offsets of the original text. `end` is exclusive. */
export interface DetectedSpan {
  readonly start: number
  readonly end: number
  readonly kind: TokenKind
  /** `entryKey` of the value: the lookup key in the token map. */
  readonly key: string
}

function hasLetterAndDigit(folded: string, span: FoldedSpan): boolean {
  const text = folded.slice(span.start, span.end)
  return DIGIT.test(text) && LOWERCASE_LETTER.test(text)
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
