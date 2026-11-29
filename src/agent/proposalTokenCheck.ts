import { isValidIban, isWalletAddress, TokenKind, UnknownTokenError } from '../pseudonym'
import { StablecoinNetwork } from '../rails/stablecoin-sim'
import { Confidence, FixAction } from '../types'
import type { TokenMap } from '../pseudonym'
import type { EvidenceBundle, Proposal } from '../types'

/** Why a proposal was not accepted. Used as the reason of the escalation that replaces it. */
export const TokenViolation = {
  NotTokens: 'proposal not made of tokens',
  AccountNotFromCustomer: 'proposed account does not come from a customer message',
  AccountNotValid: 'proposed account is not a valid IBAN or wallet address',
} as const
export type TokenViolation = (typeof TokenViolation)[keyof typeof TokenViolation]

const NAME_KINDS: readonly TokenKind[] = [TokenKind.Name]
const ACCOUNT_KINDS: readonly TokenKind[] = [TokenKind.Iban, TokenKind.Wallet, TokenKind.Account]
const NETWORKS: readonly string[] = Object.values(StablecoinNetwork)

/**
 * Checks that the beneficiary details of a resend are tokens of the case, and that a proposed account is one the
 * customer wrote in a message and that is well formed. A pure function of the evidence and the proposal. It cannot
 * tell a malicious message from a genuine correction: two approvals remain the last line of defence.
 * @param proposal - the model's proposal
 * @param tokens - the token map of the case
 * @param tokenized - the tokenized evidence the model saw
 * @returns the violation, or undefined when the proposal passes
 */
export function findTokenViolation(
  proposal: Proposal,
  tokens: TokenMap,
  tokenized: EvidenceBundle,
): TokenViolation | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined
  const { creditorName, creditorAccount, network } = proposal.params
  if (creditorName !== undefined && !isTokenOfKind(tokens, creditorName, NAME_KINDS)) return TokenViolation.NotTokens
  if (network !== undefined && !NETWORKS.includes(network)) return TokenViolation.NotTokens
  if (creditorAccount === undefined) return undefined
  if (!isTokenOfKind(tokens, creditorAccount, ACCOUNT_KINDS)) return TokenViolation.NotTokens
  if (!tokenized.customerMessages.some((message) => message.text.includes(creditorAccount))) {
    return TokenViolation.AccountNotFromCustomer
  }
  return isWellFormedAccount(tokens, creditorAccount) ? undefined : TokenViolation.AccountNotValid
}

/**
 * Builds the escalation that replaces a proposal that broke the token rules.
 * @param violation - what was wrong
 * @returns an `escalate` proposal with low confidence
 */
export function violationProposal(violation: TokenViolation): Proposal {
  return {
    action: FixAction.Escalate,
    params: { reason: violation },
    confidence: Confidence.Low,
    reasoning: `Escalated by the agent's own checks: ${violation}.`,
    evidenceRefs: [],
  }
}

function isTokenOfKind(tokens: TokenMap, value: string, kinds: readonly TokenKind[]): boolean {
  try {
    return kinds.includes(tokens.kindOf(value))
  } catch (error) {
    if (error instanceof UnknownTokenError) return false
    throw error
  }
}

function isWellFormedAccount(tokens: TokenMap, token: string): boolean {
  const value = tokens.resolve(token)
  const kind = tokens.kindOf(token)
  if (kind === TokenKind.Iban) return isValidIban(value)
  if (kind === TokenKind.Wallet) return isWalletAddress(value)
  return false
}
