import type { CaseId, ProposalId } from '../../contract/ids/entity-ids.types'

/** Routes one claimed case: screening, rules, then the agent, then the gateway dry run. */
export interface CaseRouter {
  /**
   * Works on a case a case processor has claimed, and leaves it with a proposal or escalated.
   * @param claimed - the claimed case
   * @returns what happened to the case
   */
  routeCase(claimed: ClaimedCase): Promise<CaseRouteOutcome>
}

/** A case a case processor holds a lease on. */
export interface ClaimedCase {
  readonly caseId: CaseId
  readonly lockedBy: string
  readonly attempts: number
  readonly leaseExpiresAt: Date
}

/** What routing a case ended in. */
export type CaseRouteOutcome = CaseProposed | CaseEscalated | CaseLeaseLost

/** Tags of `CaseRouteOutcome`. */
export const CaseRouteOutcomeType = {
  CaseProposed: 'caseProposed',
  CaseEscalated: 'caseEscalated',
  CaseLeaseLost: 'caseLeaseLost',
} as const

/** A rule or the agent produced a valid proposal. The case is `needs_review`. */
export interface CaseProposed {
  readonly type: typeof CaseRouteOutcomeType.CaseProposed
  readonly proposalId: ProposalId
}

/** No proposal: a sanctions match, an `escalate` proposal or a failure. The case is `escalated`. */
export interface CaseEscalated {
  readonly type: typeof CaseRouteOutcomeType.CaseEscalated
  readonly reason: string
}

/** Another case processor took the case over, so nothing was written. */
export interface CaseLeaseLost {
  readonly type: typeof CaseRouteOutcomeType.CaseLeaseLost
}
