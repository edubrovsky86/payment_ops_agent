/** What a token stands for. Stored in no database: tokens only exist in prompts and proposals. */
export const TokenKind = {
  Iban: 'IBAN',
  Name: 'NAME',
  Email: 'EMAIL',
  Wallet: 'WALLET',
  Card: 'CARD',
  Account: 'ACCOUNT',
  Identifier: 'ID',
} as const
export type TokenKind = (typeof TokenKind)[keyof typeof TokenKind]

/** Label of tokens found in free text: `[IBAN:message#1]`. */
export const FREE_TEXT_LABEL = 'message'

/** Longest free text handled per field. The rest is cut off, never passed on, and the cut is marked. */
export const MAX_FREE_TEXT_LENGTH = 10_000
/** Extra text scanned past the limit, longer than any identifier, so a cut never falls inside one. */
export const FREE_TEXT_SCAN_MARGIN = 512
export const TRUNCATED_MARKER = '[TRUNCATED]'

/** Label of a detected value that has no entry in the token map (for example in a tool result). */
export const REDACTED_LABEL = 'redacted'

/** Shortest and longest IBAN (ISO 13616). */
export const IBAN_MIN_LENGTH = 15
export const IBAN_MAX_LENGTH = 34

/** Characters of an IBAN before the part that is moved to the end for the mod-97 check (country and check digits). */
export const IBAN_PREFIX_LENGTH = 4

/** In the mod-97 check, letters count as numbers from 10 (`A` is 65 in ASCII, so the offset is 55). */
export const IBAN_LETTER_ASCII_OFFSET = 55

/**
 * A digit run of at least this many digits is treated as a card number (ISO/IEC 7812 numbers have 13 to 19
 * digits). A run that fails the Luhn check is still redacted: over-redacting costs the agent little, a leak costs a lot.
 */
export const CARD_MIN_DIGITS = 13

/** Words of a known name shorter than this are not matched alone, so common short words are not redacted. */
export const NAME_WORD_MIN_LENGTH = 3

/** Shortest account number matched literally, so a short code does not redact unrelated text. */
export const ACCOUNT_LITERAL_MIN_LENGTH = 4

/** Longest account number matched literally. A longer value is found by the generic detectors, which match whole runs. */
export const ACCOUNT_LITERAL_MAX_LENGTH = 64

/** Labels of the structured field tokens: `[NAME:debtor]`. */
export const FieldLabel = {
  Debtor: 'debtor',
  Creditor: 'creditor',
  Holder: 'holder',
} as const
export type FieldLabel = (typeof FieldLabel)[keyof typeof FieldLabel]

/** The IBAN check: the rearranged number modulo 97 must be 1. */
export const IBAN_MODULUS = 97n

/** IBAN length per country (ISO 13616 registry), as `CCnn` pairs of country code and length. */
const IBAN_LENGTH_REGISTRY =
  'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DK18 DO28 EE20 EG29 ES24 FI18 ' +
  'FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 ' +
  'LU20 LV21 MC27 MD24 ME22 MK19 MR27 MT31 MU30 NL18 NO15 PK24 PL28 PS29 PT25 QA29 RO24 RS22 SA24 SC31 SE24 SI19 ' +
  'SK24 SM27 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20'

/** Length of an IBAN by lower-case country code. */
export const IBAN_LENGTH_BY_COUNTRY: ReadonlyMap<string, number> = new Map(
  IBAN_LENGTH_REGISTRY.split(' ').map((entry) => [entry.slice(0, 2).toLowerCase(), Number(entry.slice(2))]),
)
