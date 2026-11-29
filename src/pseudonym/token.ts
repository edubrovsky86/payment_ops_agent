import { TokenKind } from './constants'

/** Matches a token such as `[IBAN:creditor]` or `[EMAIL:message#2]`. */
export const TOKEN_PATTERN = /\[([A-Z]+):([A-Za-z0-9#._-]+)\]/g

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
    case TokenKind.Card:
      return normalizeValue(kind, written)
    case TokenKind.Name:
    case TokenKind.Email:
    case TokenKind.Wallet:
    case TokenKind.Account:
      return written
    default:
      return assertNever(kind)
  }
}

function normalizeValue(kind: TokenKind, value: string): string {
  switch (kind) {
    case TokenKind.Iban:
      return value.replace(/\s+/g, '').toUpperCase()
    case TokenKind.Card:
      return value.replace(/\D/g, '')
    case TokenKind.Name:
    case TokenKind.Email:
    case TokenKind.Wallet:
    case TokenKind.Account:
      return value.trim().replace(/\s+/g, ' ').toLowerCase()
    default:
      return assertNever(kind)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled token kind ${String(value)}`)
}
