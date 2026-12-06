import { findAll } from '../span-search'
import { entryKey, TokenKind } from '../../token-format'
import { namePatterns } from './name-patterns'
import { accountPatterns } from './account-patterns'

import type { FoldedSpan } from '../span-search'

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
