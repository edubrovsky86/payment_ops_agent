import { ValidationError } from '../../contract/errors/app.errors'
import { buildTokenMap } from '../pseudonym'
import { TokenNotAllowedError, UnknownTokenError } from '../pseudonym'
import { TOKEN_PATTERN, TokenKind } from '../pseudonym'
import { StablecoinNetwork } from '../../contract/rails/rail-types'
import { FixAction } from '../../contract/cases/case-enums'
import { ProposalSource, proposalSchema } from '../../contract/gateway/proposal'

import type { TokenMap } from '../pseudonym'
import type { EvidenceBundle } from '../../contract/cases/evidence-bundle'
import type { Proposal } from '../../contract/gateway/proposal'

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

/** The result of `withRealValues`. */
export type RealValues = ProposalWithRealValues | DetokenizeFailure

/** Tags of `RealValues`. */
export const RealValuesType = {
  ProposalWithRealValues: 'proposalWithRealValues',
  DetokenizeFailure: 'detokenizeFailure',
} as const

/** The proposal with its real values. */
export interface ProposalWithRealValues {
  readonly type: typeof RealValuesType.ProposalWithRealValues
  readonly proposal: Proposal
}

/** The proposal holds a token the case does not know, or one in a place that takes none. */
export interface DetokenizeFailure {
  readonly type: typeof RealValuesType.DetokenizeFailure
  readonly reason: string
}

/** Resend parameters that name a party. The agent only sees tokens, so it can only write tokens here. */
const IDENTITY_PARAMS: readonly string[] = ['creditorName', 'creditorAccount']

/** A whole token and nothing else, such as `[IBAN:message#1]`. */
const WHOLE_TOKEN = new RegExp(`^${TOKEN_PATTERN.source}$`)

/** The first identity parameter of an agent resend that is not exactly one token. */
function rawIdentityParam(proposal: Proposal): string | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const entry = Object.entries(proposal.params).find(
    ([key, value]) => IDENTITY_PARAMS.includes(key) && value !== undefined && !WHOLE_TOKEN.test(value),
  )

  return entry?.[0]
}

const KNOWN_NETWORKS: readonly string[] = Object.values(StablecoinNetwork)

/** Whether an agent resend names a `network` the rail does not know. It has no token kind, so it is checked against this list. */
function hasUnknownNetwork(proposal: Proposal): boolean {
  if (proposal.action !== FixAction.ResendCorrected) return false

  const { network } = proposal.params

  return network !== undefined && !KNOWN_NETWORKS.includes(network)
}

function detokenize(param: string, value: unknown, tokens: TokenMap): unknown {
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

/**
 * Gives an agent proposal its real values, so policy and the dry run see what the payment will use. Proposals
 * of rules and reviewers already hold real values and pass through unchanged.
 * @param proposal - the proposal as stored or submitted
 * @param source - who made it
 * @param evidence - the case evidence, which the token map is rebuilt from
 * @returns the proposal with real values, or the reason it cannot be trusted
 */
export function withRealValues(proposal: Proposal, source: ProposalSource, evidence: EvidenceBundle): RealValues {
  if (source !== ProposalSource.Agent) return { type: RealValuesType.ProposalWithRealValues, proposal }

  const raw = rawIdentityParam(proposal)

  if (raw !== undefined)
    return { type: RealValuesType.DetokenizeFailure, reason: `Agent parameter ${raw} must be a token` }

  if (hasUnknownNetwork(proposal))
    return { type: RealValuesType.DetokenizeFailure, reason: 'Agent parameter network is not a known network' }

  try {
    return {
      type: RealValuesType.ProposalWithRealValues,
      proposal: detokenizeProposal(proposal, buildTokenMap(evidence)),
    }
  } catch (err) {
    if (err instanceof UnknownTokenError || err instanceof TokenNotAllowedError) {
      return { type: RealValuesType.DetokenizeFailure, reason: err.message }
    }

    throw err
  }
}
