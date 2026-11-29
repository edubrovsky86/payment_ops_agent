import { IBAN_LENGTH_BY_COUNTRY } from './pseudonymConstants'
import { isValidIban } from './identifierDetectors'

const COUNTRY_CODE_LENGTH = 2
const COUNTRY_CODE = /^[A-Za-z]{2}/
const NOT_ALPHANUMERIC = /[^A-Za-z0-9]/g

/** What can be said about an IBAN without naming it: its country, its length and whether its check digits hold. */
export interface IbanStructure {
  readonly countryCode: string | null
  readonly expectedLength: number | null
  readonly actualLength: number
  readonly lengthMatchesCountry: boolean
  readonly checksumValid: boolean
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
