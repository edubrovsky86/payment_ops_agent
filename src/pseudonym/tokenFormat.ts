import { UnreachableError } from '../errors'

import { TokenKind } from './pseudonymConstants'
import { foldValue } from './textFolding'

/** Matches a token such as `[IBAN:creditor]` or `[EMAIL:message#2]`. */
export const TOKEN_PATTERN = /\[([A-Z]+):([A-Za-z0-9#._-]+)\]/g

/** Matches text written like a token, with any label, so customer text can be defused (see `neutralizeTokens`). */
const TOKEN_LIKE_PATTERN = /\[([A-Za-z]+:[^[\]]*)\]/g
const SAFE_OPEN = '⟦'
const SAFE_CLOSE = '⟧'

/**
 * Formats a token.
 * @param kind - what the token stands for
 * @param label - the field (`creditor`) or numbered free-text hit (`message#1`)
 * @returns the token text
 */
export function formatToken(kind: TokenKind, label: string): string {
  return `[${kind}:${label}]`
}

/**
 * Replaces the brackets of text that looks like a token with look-alike characters of the same length, so text
 * written by a customer can never be read as a real token.
 * @param text - free text
 * @returns the text with token-like brackets defused
 */
export function neutralizeTokens(text: string): string {
  return text.replace(TOKEN_LIKE_PATTERN, (_match, inner: string) => `${SAFE_OPEN}${inner}${SAFE_CLOSE}`)
}

/**
 * Normalizes a value so the same entity written differently gets the same key.
 * @param kind - what the value is
 * @param value - the value as written
 * @returns the lookup key
 */
export function entryKey(kind: TokenKind, value: string): string {
  return `${kind}|${normalizeValue(kind, value)}`
}

/**
 * Returns the value to store for a hit found in free text. IBANs and card numbers lose their separators.
 * @param kind - what the value is
 * @param written - the text as it appears
 * @returns the canonical value
 */
export function canonicalValue(kind: TokenKind, written: string): string {
  switch (kind) {
    case TokenKind.Iban:
      return normalizeValue(kind, written).toUpperCase()
    case TokenKind.Card:
      return normalizeValue(kind, written)
    case TokenKind.Name:
    case TokenKind.Email:
    case TokenKind.Wallet:
    case TokenKind.Account:
    case TokenKind.Identifier:
      return written
    default:
      return assertNever(kind)
  }
}

function normalizeValue(kind: TokenKind, value: string): string {
  const folded = foldValue(value)
  switch (kind) {
    case TokenKind.Iban:
    case TokenKind.Wallet:
    case TokenKind.Account:
    case TokenKind.Identifier:
      return folded.replace(/[^\p{L}\p{N}]/gu, '')
    case TokenKind.Card:
      return folded.replace(/\D/g, '')
    case TokenKind.Name:
      return folded.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    case TokenKind.Email:
      return folded.trim()
    default:
      return assertNever(kind)
  }
}

function assertNever(value: never): never {
  throw new UnreachableError(`Unhandled token kind ${String(value)}`)
}
