import type { CaseId, PaymentId, ProposalId } from '../types/ids'

/** Opens a case for a failed payment. Short and idempotent: it never calls the agent. */
export interface CaseOpener {
  /**
   * Opens the case of a failed or returned payment. Opening it again returns the same case.
   * @param paymentId - the failed payment
   * @returns the case, and whether this call created it
   */
  openCase(paymentId: PaymentId): Promise<OpenedCase>
}

/** Answer of `CaseOpener.openCase`. */
export interface OpenedCase {
  readonly caseId: CaseId
  readonly created: boolean
}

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

/** A rule or the agent produced a valid proposal. The case is `needs_review`. */
export interface CaseProposed {
  readonly type: 'caseProposed'
  readonly proposalId: ProposalId
}

/** No proposal: a sanctions match, an `escalate` proposal or a failure. The case is `escalated`. */
export interface CaseEscalated {
  readonly type: 'caseEscalated'
  readonly reason: string
}

/** Another case processor took the case over, so nothing was written. */
export interface CaseLeaseLost {
  readonly type: 'caseLeaseLost'
}
