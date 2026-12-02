import { isValidIban } from '../pseudonym/ibanValidation'
import { isWalletAddress } from '../pseudonym/walletAddress'
import { TokenKind } from '../pseudonym/tokenFormat'
import { UnknownTokenError } from '../pseudonym/tokenMap'
import { SepaReasonCode, StablecoinReasonCode } from '../../contract/rails/reasonCodes'
import { StablecoinNetwork } from '../../contract/rails/railTypes'
import { Confidence } from '../../contract/gateway/proposal'
import { FixAction } from '../../contract/cases/caseEnums'
import type { TokenMap } from '../pseudonym/tokenMap'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { Proposal } from '../../contract/gateway/proposal'

/** Why a proposal was not accepted. Used as the reason of the escalation that replaces it. */
export const TokenViolation = {
  NotTokens: 'proposal not made of tokens',
  AccountNotFromCustomer: 'proposed account does not come from a customer message',
  AccountNotValid: 'proposed account is not a valid IBAN or wallet address',
  ParamNotForReasonCode: 'resend parameter does not fit the failure reason code',
} as const
export type TokenViolation = (typeof TokenViolation)[keyof typeof TokenViolation]

const NAME_KINDS: readonly TokenKind[] = [TokenKind.Name]
const ACCOUNT_KINDS: readonly TokenKind[] = [TokenKind.Iban, TokenKind.Wallet, TokenKind.Account]
/**
 * The one beneficiary detail a resend may correct for each reason code: a wrong IBAN is fixed by the account, a
 * name mismatch by the name, a wrong network by the network. Any other code, or any other detail, escalates, so a
 * customer message cannot make the model change more than the failure needs.
 */
const RESEND_PARAM_BY_REASON_CODE: Readonly<Record<string, 'creditorName' | 'creditorAccount' | 'network'>> = {
  [SepaReasonCode.IncorrectAccountNumber]: 'creditorAccount',
  [SepaReasonCode.NameMismatch]: 'creditorName',
  [StablecoinReasonCode.WrongNetwork]: 'network',
}
const NETWORKS: readonly string[] = Object.values(StablecoinNetwork)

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

function findTokenFormViolation(
  params: ResendParams,
  tokens: TokenMap,
  tokenized: EvidenceBundle,
): TokenViolation | undefined {
  const { creditorName, creditorAccount, network } = params

  if (creditorName !== undefined && !isTokenOfKind(tokens, creditorName, NAME_KINDS)) return TokenViolation.NotTokens
  if (network !== undefined && !NETWORKS.includes(network)) return TokenViolation.NotTokens
  if (creditorAccount === undefined) return undefined
  if (!isTokenOfKind(tokens, creditorAccount, ACCOUNT_KINDS)) return TokenViolation.NotTokens

  if (!tokenized.customerMessages.some((message) => message.text.includes(creditorAccount))) {
    return TokenViolation.AccountNotFromCustomer
  }

  return isWellFormedAccount(tokens, creditorAccount) ? undefined : TokenViolation.AccountNotValid
}

function paramsFitReasonCode(params: Record<string, string | undefined>, code: string | undefined): boolean {
  const allowed = code === undefined ? undefined : RESEND_PARAM_BY_REASON_CODE[code]
  const given = Object.entries(params).filter(([, value]) => value !== undefined)

  return allowed !== undefined && given.every(([key]) => key === allowed)
}

function failureCodeOf(evidence: EvidenceBundle): string | undefined {
  if (evidence.failureReasonCode !== undefined) return evidence.failureReasonCode
  return [...evidence.events].reverse().find((event) => event.reasonCode !== undefined)?.reasonCode
}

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

  const violation = findTokenFormViolation(proposal.params, tokens, tokenized)

  if (violation !== undefined) return violation

  return paramsFitReasonCode(proposal.params, failureCodeOf(tokenized))
    ? undefined
    : TokenViolation.ParamNotForReasonCode
}

type ResendParams = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>['params']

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
