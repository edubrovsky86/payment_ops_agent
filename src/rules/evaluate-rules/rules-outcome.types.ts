import type { ProposalSource } from '../../../contract/gateway/proposal.types'

import type { Proposal } from '../../../contract/gateway/proposal.types'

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

/** Tags of `RulesOutcome`. */
export const RulesOutcomeType = {
  RuleProposal: 'ruleProposal',
  RouteToAgent: 'routeToAgent',
  RouteToCompliance: 'routeToCompliance',
} as const

/** A rule produced a fix. The proposal still needs approval before the gateway acts. */
export interface RuleProposal {
  readonly type: typeof RulesOutcomeType.RuleProposal
  readonly source: typeof ProposalSource.Rules
  readonly proposal: Proposal
}

/** No rule decides this case: the agent handles it. */
export interface RouteToAgent {
  readonly type: typeof RulesOutcomeType.RouteToAgent
  readonly reason: RouteReason
}

/** The case needs a compliance decision. Rules never propose for it. */
export interface RouteToCompliance {
  readonly type: typeof RulesOutcomeType.RouteToCompliance
  readonly reason: RouteReason
}

/** Outcome of the rules engine for one case. */
export type RulesOutcome = RuleProposal | RouteToAgent | RouteToCompliance
