import { ValidationError } from '../errors'
import { proposalSchema } from '../types'
import type { Proposal } from '../types'

import type { TokenMap } from './token-map'

/**
 * Turns the tokens in a proposal's parameters back into real values, so policy checks and dry runs see what the
 * payment will really use. `reasoning` and `evidenceRefs` stay as written.
 * @param proposal - a proposal whose parameters may hold tokens
 * @param tokens - the token map rebuilt from the case evidence
 * @returns a validated proposal with real values
 * @throws UnknownTokenError when a parameter holds a token the map does not know
 * @throws ValidationError when the result is no longer a valid proposal
 */
export function detokenizeProposal(proposal: Proposal, tokens: TokenMap): Proposal {
  const params = Object.fromEntries(
    Object.entries(proposal.params).map(([key, value]) => [key, detokenize(value, tokens)]),
  )
  const parsed = proposalSchema.safeParse({
    action: proposal.action,
    params,
    confidence: proposal.confidence,
    reasoning: proposal.reasoning,
    evidenceRefs: proposal.evidenceRefs,
  })
  if (!parsed.success) throw new ValidationError('Detokenized proposal is invalid', { cause: parsed.error })
  return parsed.data
}

function detokenize(value: unknown, tokens: TokenMap): unknown {
  return typeof value === 'string' ? tokens.detokenizeText(value) : value
}
