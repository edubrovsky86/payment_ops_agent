import { z } from 'zod'

import { describeIban, TokenKind } from '../../pseudonym'
import { defineTool } from './agentTool'
import type { AgentTool } from './agentTool'
import { resolveToken } from './caseToolContext'
import type { CaseToolContext } from './caseToolContext'

export const VALIDATE_IBAN_TOOL = 'validate_iban'

const IBAN_KINDS = [TokenKind.Iban, TokenKind.Account]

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
    run: (input) => describeIban(resolveToken(context, input.iban, IBAN_KINDS)),
  })
}
