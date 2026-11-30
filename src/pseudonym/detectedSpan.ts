import type { TokenKind } from './tokenKind'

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
