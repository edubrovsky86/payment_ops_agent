import { DIGIT, foldText, NON_ALPHANUMERIC_ALL } from './detection/text-folding/text-folding'

/** An IBAN starts with a two-letter country code. */
export const COUNTRY_CODE_LENGTH = 2
const COUNTRY_CODE = /^[A-Za-z]{2}/
const NOT_ALPHANUMERIC = /[^A-Za-z0-9]/g

/** Country code, two check digits, then the account part. */
const IBAN_SHAPE = /^[a-z]{2}\d{2}[a-z0-9]+$/
/** Shortest and longest IBAN (ISO 13616). */
export const IBAN_MIN_LENGTH = 15
export const IBAN_MAX_LENGTH = 34

/** Characters of an IBAN before the part that is moved to the end for the mod-97 check (country and check digits). */
export const IBAN_PREFIX_LENGTH = 4

/** In the mod-97 check, letters count as numbers from 10 (`A` is 65 in ASCII, so the offset is 55). */
const IBAN_LETTER_ASCII_OFFSET = 55

/** The IBAN check: the rearranged number modulo 97 must be 1. */
const IBAN_MODULUS = 97n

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

/** What can be said about an IBAN without naming it: its country, its length and whether its check digits hold. */
export interface IbanStructure {
  readonly countryCode: string | null
  readonly expectedLength: number | null
  readonly actualLength: number
  readonly lengthMatchesCountry: boolean
  readonly checksumValid: boolean
}

/**
 * Tells whether an account string is an IBAN with valid check digits.
 * @param account - the account as written
 * @returns true for a valid IBAN, with or without separators, in any case
 */
export function isValidIban(account: string): boolean {
  const compact = foldText(account).folded.replace(NON_ALPHANUMERIC_ALL, '')

  if (compact.length < IBAN_MIN_LENGTH || compact.length > IBAN_MAX_LENGTH) return false
  if (!IBAN_SHAPE.test(compact)) return false

  const rearranged = compact.slice(IBAN_PREFIX_LENGTH) + compact.slice(0, IBAN_PREFIX_LENGTH)

  const digits = [...rearranged]
    .map((char) => (DIGIT.test(char) ? char : String(char.toUpperCase().charCodeAt(0) - IBAN_LETTER_ASCII_OFFSET)))
    .join('')

  return BigInt(digits) % IBAN_MODULUS === 1n
}

/**
 * Describes the structure of an IBAN: country code, length against the ISO 13616 registry and the mod-97 check.
 * @param value - an IBAN or an account string that should be one, with or without separators
 * @returns the structure, safe to show to a model
 */
export function describeIban(value: string): IbanStructure {
  const compact = value.replace(NOT_ALPHANUMERIC, '')
  const country = COUNTRY_CODE.test(compact) ? compact.slice(0, COUNTRY_CODE_LENGTH).toUpperCase() : undefined
  const expectedLength = country === undefined ? undefined : IBAN_LENGTH_BY_COUNTRY.get(country.toLowerCase())

  return {
    countryCode: country ?? null,
    expectedLength: expectedLength ?? null,
    actualLength: compact.length,
    lengthMatchesCountry: expectedLength === compact.length,
    checksumValid: isValidIban(value),
  }
}
