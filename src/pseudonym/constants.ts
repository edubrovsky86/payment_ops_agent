/** What a token stands for. Stored in no database: tokens only exist in prompts and proposals. */
export const TokenKind = {
  Iban: 'IBAN',
  Name: 'NAME',
  Email: 'EMAIL',
  Wallet: 'WALLET',
  Card: 'CARD',
  Account: 'ACCOUNT',
} as const
export type TokenKind = (typeof TokenKind)[keyof typeof TokenKind]

/** Label of tokens found in free text: `[IBAN:message#1]`. */
export const FREE_TEXT_LABEL = 'message'

/** Label of a detected value that has no entry in the token map (for example in a tool result). */
export const REDACTED_LABEL = 'redacted'

/** Shortest and longest IBAN (ISO 13616). */
export const IBAN_MIN_LENGTH = 15
export const IBAN_MAX_LENGTH = 34

/** Card numbers have 13 to 19 digits (ISO/IEC 7812). */
export const CARD_MIN_DIGITS = 13
export const CARD_MAX_DIGITS = 19

/** The IBAN check: the rearranged number modulo 97 must be 1. */
export const IBAN_MODULUS = 97n
