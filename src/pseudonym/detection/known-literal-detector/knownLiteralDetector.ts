import { findAll } from '../spanSearch'
import { entryKey, TokenKind } from '../../tokenFormat'
import { namePatterns } from './namePatterns'
import { accountPatterns } from './accountPatterns'

import type { FoldedSpan } from '../spanSearch'

/** A value known from the evidence bundle that is searched for in free text. */
export interface KnownLiteral {
  readonly kind: TokenKind
  readonly value: string
}

/** Finds a known name or account in the folded text, in any spelling the patterns allow. */
export function findKnown(folded: string, literal: KnownLiteral): readonly FoldedSpan[] {
  const key = entryKey(literal.kind, literal.value)
  const patterns = literal.kind === TokenKind.Name ? namePatterns(literal.value) : accountPatterns(literal.value)

  return patterns.flatMap((pattern) => findAll(folded, pattern, literal.kind).map((span) => ({ ...span, key })))
}
