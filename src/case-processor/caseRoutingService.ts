import { LeaseLostError, NotFoundError, UnreachableError } from '../errors/index'
import { evaluateRules, RulesOutcomeType } from '../rules/evaluateRules'
import { ProposalAuthorType } from '../gateway/proposalAuthors'
import { CaseRouteOutcomeType } from '../cases/caseRouter'
import { SubmittedProposalType } from '../gateway/proposalOutcomes'

import type { Logger } from '../logger/index'
import type { Gateway, SubmitProposalRequest } from '../gateway/gatewayService'
import type { SubmittedProposal } from '../gateway/proposalOutcomes'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { CaseStore } from '../cases/caseStore'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'
import type { CaseAgent } from '../agent'
import type { CaseQueue } from './caseProcessor'

/** Reason recorded when an agent case is escalated because no model is configured. */
export const AGENT_NOT_CONFIGURED_REASON = 'agent not configured'

/** What the routing service is built from. Without an `agent`, cases for the agent are escalated. */
export interface CaseRoutingDependencies {
  readonly cases: CaseStore
  readonly gateway: Gateway
  readonly queue: CaseQueue
  readonly logger: Logger
  readonly agent?: CaseAgent
}

/**
 * Routes one claimed case: compliance cases are escalated and never reach rules or the agent, rules come first,
 * the agent takes what the rules leave, and every proposal goes through the gateway with the lease holder named.
 * It throws for infrastructure errors and unexpected conflicts, which the case processor logs.
 */
export class CaseRoutingService implements CaseRouter {
  constructor(private readonly _deps: CaseRoutingDependencies) {}

  public async routeCase(claimed: ClaimedCase): Promise<CaseRouteOutcome> {
    const record = await this._deps.cases.findCase(claimed.caseId)
    if (record === undefined) throw new NotFoundError(`Case not found: ${claimed.caseId}`)

    const outcome = evaluateRules(record.evidence)

    switch (outcome.type) {
      case RulesOutcomeType.RouteToCompliance:
        return this._escalate(claimed, `Compliance route: ${outcome.reason}`)
      case RulesOutcomeType.RuleProposal:
        return this._submit({
          caseId: claimed.caseId,
          proposal: outcome.proposal,
          author: { type: ProposalAuthorType.RulesAuthor },
          lockedBy: claimed.lockedBy,
        })
      case RulesOutcomeType.RouteToAgent:
        return this._routeToAgent(claimed, record.evidence)
      default:
        throw new UnreachableError(`Unhandled rules outcome: ${JSON.stringify(outcome satisfies never)}`)
    }
  }

  private async _routeToAgent(claimed: ClaimedCase, evidence: EvidenceBundle): Promise<CaseRouteOutcome> {
    const { agent } = this._deps

    if (agent === undefined) {
      this._deps.logger.warn({ caseId: claimed.caseId }, 'No agent is configured: escalating the case')
      return this._escalate(claimed, AGENT_NOT_CONFIGURED_REASON)
    }

    const request = await agent.propose(evidence)

    return this._submit({ ...request, lockedBy: claimed.lockedBy })
  }

  /**
   * A lost lease surfaces from the gateway as a `LeaseLostError` and is an outcome. Every other error propagates,
   * other `ConflictError`s included: with the case row locked and the lease held they mean an unexpected state,
   * so the case processor logs them with the case id and releases the case, and the attempt limit escalates it.
   */
  private async _submit(request: SubmitProposalRequest): Promise<CaseRouteOutcome> {
    try {
      return toRouteOutcome(await this._deps.gateway.submit(request))
    } catch (err) {
      if (err instanceof LeaseLostError) return { type: CaseRouteOutcomeType.CaseLeaseLost }
      throw err
    }
  }

  private async _escalate(claimed: ClaimedCase, reason: string): Promise<CaseRouteOutcome> {
    const applied = await this._deps.queue.escalate(claimed, reason)
    return applied ? { type: CaseRouteOutcomeType.CaseEscalated, reason } : { type: CaseRouteOutcomeType.CaseLeaseLost }
  }
}

function toRouteOutcome(submitted: SubmittedProposal): CaseRouteOutcome {
  switch (submitted.type) {
    case SubmittedProposalType.ProposalStored:
      return { type: CaseRouteOutcomeType.CaseProposed, proposalId: submitted.proposalId }
    case SubmittedProposalType.ProposalBlocked:
    case SubmittedProposalType.CaseEscalatedByProposal:
      return { type: CaseRouteOutcomeType.CaseEscalated, reason: submitted.reason }
    default:
      throw new UnreachableError(`Unhandled submission: ${JSON.stringify(submitted satisfies never)}`)
  }
}
