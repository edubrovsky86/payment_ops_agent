import { entryKey } from '../token-format'

import type { TokenKind } from '../token-format'

/** Up to three characters that are not letters or digits between the characters of an account or card number. */
export const GAP = '[^\\p{L}\\p{N}]{0,3}'

/** A detected piece of text in offsets of the folded text. `end` is exclusive. */
export interface FoldedSpan {
  readonly start: number
  readonly end: number
  readonly kind: TokenKind
  readonly key: string
}

/**
 * Finds every match of a pattern in the folded text.
 * @param folded - the folded text
 * @param pattern - a global pattern
 * @param kind - the kind of token a match stands for
 * @returns one span per match
 */
export function findAll(folded: string, pattern: RegExp, kind: TokenKind): readonly FoldedSpan[] {
  return [...folded.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
    key: entryKey(kind, match[0]),
  }))
}
