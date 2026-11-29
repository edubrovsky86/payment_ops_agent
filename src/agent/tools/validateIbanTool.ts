import { z } from 'zod'

import { IBAN_LENGTH_BY_COUNTRY } from '../../pseudonym/pseudonymConstants'
import { isValidIban } from '../../pseudonym/identifierDetectors'
import { defineTool } from './agentTool'
import type { AgentTool } from './agentTool'
import type { CaseToolContext } from './caseToolContext'

export const VALIDATE_IBAN_TOOL = 'validate_iban'

const COUNTRY_CODE_LENGTH = 2
const COUNTRY_CODE = /^[A-Za-z]{2}/
const NOT_ALPHANUMERIC = /[^A-Za-z0-9]/g

const inputSchema = z.strictObject({
  iban: z.string().describe('A token of an account or IBAN from the evidence, for example [IBAN:creditor]'),
})

/**
 * Checks an IBAN the case holds: country, length for the country and the mod-97 check digits.
 * @param context - the case whose tokens the tool resolves
 * @returns the tool
 */
export function createValidateIbanTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: VALIDATE_IBAN_TOOL,
    description:
      'Checks the structure of an IBAN given by token: country code, whether its length matches the country, and ' +
      'whether the check digits are valid. Use it to tell a mistyped IBAN from a valid one.',
    inputSchema,
    run: (input) => describeIban(context.tokens.resolve(input.iban)),
  })
}

function describeIban(value: string): Record<string, unknown> {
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
