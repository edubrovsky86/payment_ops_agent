import { assertNever } from '../../contract/errors/appErrors'
import { ApprovalsRequired, BlockCode, PolicyDecisionType } from '../../contract/gateway/policyDecision'
import { CaseRoute, FixAction } from '../../contract/cases/caseEnums'
import { PaymentStatus } from '../../contract/payments/payment'
import { ProposalSource } from '../../contract/gateway/proposal'
import { Role } from '../../contract/auth/session'
import { minorUnitsPerMajor } from '../../contract/money/currency'
import { screenPayment } from '../screening/screenPayment'
import { ScreeningResultType } from '../screening/screenPayment'

import type { PolicyBlocked, PolicyDecision } from '../../contract/gateway/policyDecision'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { Currency } from '../../contract/money/currency'
import type { Proposal } from '../../contract/gateway/proposal'
import type { Party } from '../../contract/rails/railTypes'

/** Who or what made a proposal or an approval. */
export type PolicyActor = SystemActor | UserActor

/** Tags of `PolicyActor`. */
export const PolicyActorType = {
  SystemActor: 'systemActor',
  UserActor: 'userActor',
} as const

/** The rules engine or the agent. */
export interface SystemActor {
  readonly type: typeof PolicyActorType.SystemActor
  readonly source: typeof ProposalSource.Rules | typeof ProposalSource.Agent
}

/** A logged-in reviewer. The name is the reviewer identity. */
export interface UserActor {
  readonly type: typeof PolicyActorType.UserActor
  readonly name: string
  readonly role: Role
}

/** A proposal to check, with its evidence and its author. Parameters must already hold real values, not tokens. */
export interface PolicyRequest {
  readonly proposal: Proposal
  readonly evidence: EvidenceBundle
  readonly proposer: PolicyActor
}

/** A reviewer's attempt to approve an open proposal. */
export interface ApprovalRequest {
  readonly action: FixAction
  readonly route: CaseRoute
  readonly proposer: PolicyActor
  readonly approver: UserActor
}

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

/** Tags of `ApprovalCheck`. */
export const ApprovalCheckType = {
  ApprovalAllowed: 'approvalAllowed',
  ApprovalBlocked: 'approvalBlocked',
} as const

/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: typeof ApprovalCheckType.ApprovalAllowed
}

/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: typeof ApprovalCheckType.ApprovalBlocked
  readonly code: BlockCode
  readonly reason: string
}

/** Largest `return_to_sender`, in major units of the payment currency. Returns send money back where it came from, which is low risk. Above this the proposal is blocked and the case is escalated. */
export const MAX_RETURN_AMOUNT = 100_000n

/** Largest `resend_corrected`, in major units of the payment currency. A resend sends money to new details, the riskier direction, so the limit is lower. */
export const MAX_RESEND_AMOUNT = 25_000n

/** At or above this amount, in major units of the payment currency, a money-moving fix needs two approvals. */
export const DUAL_APPROVAL_AMOUNT = 10_000n

/**
 * Fixes each route allows (docs/domain.md, Fix actions). A compliance case for a regulatory reason (`RR04`, a flagged
 * address) can be returned or asked about; a sanctions match is narrower (`SANCTIONS_HOLD_ACTIONS`).
 */
const ALLOWED_ACTIONS_BY_ROUTE: Readonly<Record<CaseRoute, readonly FixAction[]>> = {
  [CaseRoute.Rules]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Agent]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo, FixAction.Escalate],
  [CaseRoute.Compliance]: [FixAction.ReturnToSender, FixAction.RequestInfo],
}

/**
 * Fixes a sanctions match allows: the funds are held in suspense, and the one exit is a return once compliance has
 * cleared a false positive (two approvals, each with a note). No customer-facing action: `request_info` would tip
 * the customer off. Freezing and reporting a confirmed match are out of scope.
 */
const SANCTIONS_HOLD_ACTIONS: readonly FixAction[] = [FixAction.ReturnToSender]

/** Resend parameters that would change what is sent. A resend keeps the original amount and currency (no foreign exchange). */
const IMMUTABLE_RESEND_PARAMS: readonly string[] = ['amount', 'currency']

type ResendProposal = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>

/**
 * Whether a compliance case is a sanctions match: screening matches a party of the payment, or the gateway held the
 * case because a proposed resend matched.
 * @param evidence - the case evidence
 * @returns true for a sanctions match on the compliance route
 */
export function isSanctionsHold(evidence: EvidenceBundle): boolean {
  if (evidence.route !== CaseRoute.Compliance) return false
  if (evidence.sanctionsHold === true) return true

  const { debtor, creditor } = evidence.payment

  return screenPayment({ debtor, creditor }).type === ScreeningResultType.ScreeningMatch
}

function allowedActions(evidence: EvidenceBundle): readonly FixAction[] {
  return isSanctionsHold(evidence) ? SANCTIONS_HOLD_ACTIONS : ALLOWED_ACTIONS_BY_ROUTE[evidence.route]
}

function blocked(code: BlockCode, reason: string): PolicyBlocked {
  return { type: PolicyDecisionType.PolicyBlocked, code, reason }
}

function checkRoute(action: FixAction, evidence: EvidenceBundle): PolicyBlocked | undefined {
  if (allowedActions(evidence).includes(action)) return undefined

  if (isSanctionsHold(evidence)) {
    return blocked(
      BlockCode.ActionNotAllowedOnRoute,
      `${action} is not allowed on a sanctions match: the funds are held, and only a cleared match is returned`,
    )
  }

  return blocked(BlockCode.ActionNotAllowedOnRoute, `${action} is not allowed on route ${evidence.route}`)
}

function isAgent(actor: PolicyActor): boolean {
  return actor.type === PolicyActorType.SystemActor && actor.source === ProposalSource.Agent
}

/** Rules only work route `rules` and the agent only route `agent`. Users may propose on any route. */
function isProposerForRoute(proposer: PolicyActor, route: CaseRoute): boolean {
  if (proposer.type === PolicyActorType.UserActor) return true
  return proposer.source === route
}

function describeActor(actor: PolicyActor): string {
  return actor.type === PolicyActorType.UserActor ? `User ${actor.name}` : `The ${actor.source} actor`
}

function checkProposer(action: FixAction, route: CaseRoute, proposer: PolicyActor): PolicyBlocked | undefined {
  if (action === FixAction.Escalate && !isAgent(proposer)) {
    return blocked(BlockCode.EscalateAgentOnly, 'Only the agent can escalate')
  }

  if (!isProposerForRoute(proposer, route)) {
    return blocked(BlockCode.ProposerNotForRoute, `${describeActor(proposer)} cannot propose on route ${route}`)
  }

  if (
    route === CaseRoute.Compliance &&
    !(proposer.type === PolicyActorType.UserActor && proposer.role === Role.Compliance)
  ) {
    return blocked(BlockCode.RoleNotPermitted, 'Compliance cases are handled by the compliance role only')
  }

  return undefined
}

function checkResendImmutable(proposal: Proposal): PolicyBlocked | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const changed = Object.keys(proposal.params).filter((key) => IMMUTABLE_RESEND_PARAMS.includes(key))

  if (changed.length === 0) return undefined

  return blocked(BlockCode.ResendChangesAmountOrCurrency, `A resend cannot change ${changed.join(' or ')}`)
}

/**
 * The beneficiary a resend would pay: the original creditor with the proposal's corrections applied.
 * @param proposal - the resend, with real values
 * @param evidence - the case evidence
 * @returns the resulting creditor
 */
export function resendCreditor(proposal: ResendProposal, evidence: EvidenceBundle): Party {
  const { creditor } = evidence.payment
  const network = proposal.params.network ?? creditor.network

  return {
    name: proposal.params.creditorName ?? creditor.name,
    account: proposal.params.creditorAccount ?? creditor.account,
    ...(network === undefined ? {} : { network }),
  }
}

/** A resend is a new outgoing payment, so its parties are screened like one: an edit cannot pay a listed name. */
function checkResendScreening(proposal: Proposal, evidence: EvidenceBundle): PolicyBlocked | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const screening = screenPayment({ debtor: evidence.payment.debtor, creditor: resendCreditor(proposal, evidence) })

  if (screening.type === ScreeningResultType.ScreeningClear) return undefined

  // No list entry or score: the reason reaches the reviewer who proposed it, who may not be compliance.
  return blocked(
    BlockCode.SanctionsMatch,
    `Sanctions screening matched the resend's ${screening.party}: the case is held for compliance`,
  )
}

function maxAmountMajor(action: FixAction): bigint | undefined {
  switch (action) {
    case FixAction.ReturnToSender:
      return MAX_RETURN_AMOUNT
    case FixAction.ResendCorrected:
      return MAX_RESEND_AMOUNT
    case FixAction.RequestInfo:
    case FixAction.Escalate:
      return undefined
    default:
      return assertNever(action)
  }
}

function majorToMinor(major: bigint, currency: Currency): bigint {
  return major * minorUnitsPerMajor(currency)
}

function checkAmountLimit(action: FixAction, evidence: EvidenceBundle): PolicyBlocked | undefined {
  const limit = maxAmountMajor(action)

  if (limit === undefined) return undefined

  const { amount, currency } = evidence.payment

  if (amount <= majorToMinor(limit, currency)) return undefined

  return blocked(BlockCode.AmountAboveLimit, `${action} is limited to ${limit} ${currency}`)
}

function allowed(approvalsRequired: ApprovalsRequired, reason: string): PolicyDecision {
  return { type: PolicyDecisionType.PolicyAllowed, approvalsRequired, reason }
}

function isAtOrAboveDualApproval(evidence: EvidenceBundle): boolean {
  const { amount, currency } = evidence.payment
  return amount >= majorToMinor(DUAL_APPROVAL_AMOUNT, currency)
}

/** True when the same debtor has no settled payment to the account (and network) the resend would pay. */
function isNewBeneficiary(proposal: ResendProposal, evidence: EvidenceBundle): boolean {
  const { debtor, currency } = evidence.payment
  const { account, network } = resendCreditor(proposal, evidence)

  return !evidence.priorPayments.some(
    (prior) =>
      prior.status === PaymentStatus.Settled &&
      prior.currency === currency &&
      prior.debtor.account === debtor.account &&
      prior.creditor.account === account &&
      prior.creditor.network === network,
  )
}

/** Approval count and its reason, per action. Exhaustive over `FixAction`. */
function allow(proposal: Proposal, evidence: EvidenceBundle): PolicyDecision {
  switch (proposal.action) {
    case FixAction.Escalate:
      return allowed(ApprovalsRequired.None, 'An escalation needs no approval')
    case FixAction.RequestInfo:
      return allowed(ApprovalsRequired.One, 'No money moves')
    case FixAction.ReturnToSender:
      if (isSanctionsHold(evidence)) {
        return allowed(ApprovalsRequired.Two, 'Releasing the funds of a sanctions match needs two compliance approvals')
      }
      return isAtOrAboveDualApproval(evidence)
        ? allowed(ApprovalsRequired.Two, 'Amount is at or above the dual approval amount')
        : allowed(ApprovalsRequired.One, 'Within limit')
    case FixAction.ResendCorrected:
      if (isNewBeneficiary(proposal, evidence)) {
        return allowed(ApprovalsRequired.Two, 'Resend to a beneficiary never paid successfully before')
      }
      return isAtOrAboveDualApproval(evidence)
        ? allowed(ApprovalsRequired.Two, 'Amount is at or above the dual approval amount')
        : allowed(ApprovalsRequired.One, 'Within limit')
    default:
      return assertNever(proposal)
  }
}

/**
 * Decides whether a proposal is allowed and how many approvals it needs. Pure: the same request always gives
 * the same decision. Checks run in this order: route, actor, resend immutability, sanctions screening of the
 * resend's beneficiary, amount limit, approval count.
 */
export function evaluateProposal(request: PolicyRequest): PolicyDecision {
  const { proposal, evidence, proposer } = request

  return (
    checkRoute(proposal.action, evidence) ??
    checkProposer(proposal.action, evidence.route, proposer) ??
    checkResendImmutable(proposal) ??
    checkResendScreening(proposal, evidence) ??
    checkAmountLimit(proposal.action, evidence) ??
    allow(proposal, evidence)
  )
}

/**
 * The fixes a reviewer may propose on a case: the route's actions, narrowed for a sanctions match, without `escalate`
 * (the agent's alone).
 * @param evidence - the case evidence
 * @returns the actions
 */
export function reviewerActions(evidence: EvidenceBundle): readonly FixAction[] {
  return allowedActions(evidence).filter((action) => action !== FixAction.Escalate)
}

/**
 * Whether each approval of this proposal must carry a note: releasing the funds of a sanctions match says why the
 * match was a false positive.
 * @param action - the proposed fix
 * @param evidence - the case evidence
 * @returns true when an approval without a note is refused
 */
export function approvalNeedsNote(action: FixAction, evidence: EvidenceBundle): boolean {
  return action === FixAction.ReturnToSender && isSanctionsHold(evidence)
}

function approvalBlocked(code: BlockCode, reason: string): ApprovalCheck {
  return { type: ApprovalCheckType.ApprovalBlocked, code, reason }
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase()
}

/** Reviewer names match ignoring surrounding whitespace, case and Unicode compatibility forms. */
/**
 * Whether two display names are the same reviewer, ignoring case, surrounding spaces and Unicode compatibility forms.
 * Mock-auth identity is the display name (docs/decisions.md, 11), so this is the four-eyes comparison.
 */
export function isSameName(left: string, right: string): boolean {
  return normalizeName(left) === normalizeName(right)
}

/**
 * Decides whether a reviewer may approve an open proposal: the role must fit the route, and the author of a
 * proposal cannot approve it. Whether the approval count is reached is the caller's job.
 */
export function evaluateApproval(request: ApprovalRequest): ApprovalCheck {
  const { action, route, proposer, approver } = request

  if (action === FixAction.Escalate) {
    return approvalBlocked(BlockCode.NoApprovalNeeded, 'An escalation needs no approval')
  }

  if (route === CaseRoute.Compliance && approver.role !== Role.Compliance) {
    return approvalBlocked(BlockCode.RoleNotPermitted, 'Compliance cases are approved by the compliance role only')
  }

  if (proposer.type === PolicyActorType.UserActor && isSameName(proposer.name, approver.name)) {
    return approvalBlocked(BlockCode.AuthorCannotApprove, 'The author of a proposal cannot approve it')
  }

  return { type: ApprovalCheckType.ApprovalAllowed }
}
