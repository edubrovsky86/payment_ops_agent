import type { Proposal } from '../../contract/gateway/proposal'
import type { ProposalSource } from '../../contract/gateway/proposalSource'

/** Why the rules engine handed a case on. Shown in the case history. */
export const RouteReason = {
  NoReasonCode: 'The payment has no failure reason code',
  ScreeningMatch: 'Sanctions screening matched a party of the payment',
  ComplianceReasonCode: 'The reason code needs a compliance decision',
  AlreadyCompliance: 'The case is already on the compliance route',
  NoRuleForReasonCode: 'No rule covers this reason code',
  DuplicateNotConfirmed: 'No settled payment with the same details within the duplicate window',
} as const
export type RouteReason = (typeof RouteReason)[keyof typeof RouteReason]

export const RuleProposal = 'ruleProposal'
/** A rule produced a fix. The proposal still needs approval before the gateway acts. */
export interface RuleProposal {
  readonly type: typeof RuleProposal
  readonly source: typeof ProposalSource.Rules
  readonly proposal: Proposal
}

export const RouteToAgent = 'routeToAgent'
/** No rule decides this case: the agent handles it. */
export interface RouteToAgent {
  readonly type: typeof RouteToAgent
  readonly reason: RouteReason
}

export const RouteToCompliance = 'routeToCompliance'
/** The case needs a compliance decision. Rules never propose for it. */
export interface RouteToCompliance {
  readonly type: typeof RouteToCompliance
  readonly reason: RouteReason
}

/** Outcome of the rules engine for one case. */
export type RulesOutcome = RuleProposal | RouteToAgent | RouteToCompliance
