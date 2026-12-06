import { ValidationError } from '../../../../contract/errors/app.errors'
import { TokenKind } from '../../../pseudonym'
import { proposalSchema } from '../../../../contract/gateway/proposal.types'

import type { TokenMap } from '../../../pseudonym'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

const NAME_TOKENS: readonly TokenKind[] = [TokenKind.Name]

const ACCOUNT_TOKENS: readonly TokenKind[] = [TokenKind.Iban, TokenKind.Wallet, TokenKind.Account]

const NO_TOKENS: readonly TokenKind[] = []

/**
 * The token kinds each proposal parameter accepts. Any other parameter, including the free-text `message` and
 * `reason`, accepts none: a message to a customer must not carry counterparty data.
 */
const PARAM_TOKEN_KINDS: ReadonlyMap<string, readonly TokenKind[]> = new Map([
  ['creditorName', NAME_TOKENS],
  ['creditorAccount', ACCOUNT_TOKENS],
])

export function detokenize(param: string, value: unknown, tokens: TokenMap): unknown {
  if (typeof value !== 'string') return value
  return tokens.detokenizeText(value, PARAM_TOKEN_KINDS.get(param) ?? NO_TOKENS)
}

/**
 * Turns the tokens in a proposal's parameters back into real values, so policy checks and dry runs see what the
 * payment will really use. `reasoning` and `evidenceRefs` stay as written.
 * @param proposal - a proposal whose parameters may hold tokens
 * @param tokens - the token map rebuilt from the case evidence
 * @returns a validated proposal with real values
 * @throws UnknownTokenError when a parameter holds a token the map does not know
 * @throws TokenNotAllowedError when a parameter holds a token of a kind it does not accept
 * @throws ValidationError when the result is no longer a valid proposal
 */
export function detokenizeProposal(proposal: Proposal, tokens: TokenMap): Proposal {
  const params = Object.fromEntries(
    Object.entries(proposal.params).map(([key, value]) => [key, detokenize(key, value, tokens)]),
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
