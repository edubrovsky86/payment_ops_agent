import { findAll, GAP } from '../span-search'
import { DIGIT } from '../text-folding/text-folding'
import { TokenKind } from '../../token-format'

import type { FoldedSpan } from '../span-search'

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

/** A long run with a digit that no other detector covers, with the next group when it looks like its continuation. */
export function findLongIdentifiers(folded: string, specific: readonly FoldedSpan[]): readonly FoldedSpan[] {
  return findAll(folded, LONG_IDENTIFIER, TokenKind.Identifier)
    .filter((span) => DIGIT.test(folded.slice(span.start, span.end)))
    .filter((span) => !specific.some((other) => other.start <= span.start && other.end >= span.end))
    .map((span) => {
      const tail = LONG_IDENTIFIER_TAIL.exec(folded.slice(span.end, span.end + LONG_IDENTIFIER_TAIL_SCAN))
      return tail ? { ...span, end: span.end + tail[0].length } : span
    })
}
