import { z } from 'zod'

import { TokenKind } from '../../pseudonym'
import { nameSimilarity } from '../../screening'
import { defineTool } from './agentTool'
import type { AgentTool } from './agentTool'
import { resolveToken } from './caseToolContext'
import type { CaseToolContext } from './caseToolContext'

export const COMPARE_NAMES_TOOL = 'compare_names'

const SIMILARITY_DECIMALS = 3
const NAME_KINDS = [TokenKind.Name]

const inputSchema = z.strictObject({
  nameA: z.string().describe('A NAME token from the evidence, for example [NAME:creditor]'),
  nameB: z.string().describe('Another NAME token from the evidence, for example [NAME:holder]'),
})

/**
 * Compares two names the case holds. The model never sees the names: it gets a similarity score.
 * @param context - the case whose tokens the tool resolves
 * @returns the tool
 */
export function createCompareNamesTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: COMPARE_NAMES_TOOL,
    description:
      'Compares two names by token and returns their similarity from 0 (nothing in common) to 1 (identical), ' +
      'ignoring case, accents, punctuation, legal suffixes and word order. Use it for name mismatches (BE01).',
    inputSchema,
    run: (input) => {
      const score = nameSimilarity(
        resolveToken(context, input.nameA, NAME_KINDS),
        resolveToken(context, input.nameB, NAME_KINDS),
      )

      return { similarity: Number(score.toFixed(SIMILARITY_DECIMALS)) }
    },
  })
}
