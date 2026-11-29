import type { Proposal, ProposalSource } from '../types'
import type { RouteReason } from './constants'

/** A rule produced a fix. The proposal still needs approval before the gateway acts. */
export interface RuleProposal {
  readonly type: 'ruleProposal'
  readonly source: typeof ProposalSource.Rules
  readonly proposal: Proposal
}

/** No rule decides this case: the agent handles it. */
export interface RouteToAgent {
  readonly type: 'routeToAgent'
  readonly reason: RouteReason
}

/** The case needs a compliance decision. Rules never propose for it. */
export interface RouteToCompliance {
  readonly type: 'routeToCompliance'
  readonly reason: RouteReason
}

/** Outcome of the rules engine for one case. */
export type RulesOutcome = RuleProposal | RouteToAgent | RouteToCompliance
