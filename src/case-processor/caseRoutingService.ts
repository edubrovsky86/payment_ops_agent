import { ConflictError, NotFoundError, UnreachableError } from '../errors/index'
import { evaluateRules } from '../rules/index'
import { RulesOutcomeType } from '../rules/rulesOutcome'
import { ProposalAuthorType } from '../gateway/proposalAuthors'
import { CaseRouteOutcomeType } from '../cases/caseRouter'
import { SubmittedProposalType } from '../gateway/proposalSubmitter'

import type { Logger } from '../logger/index'
import type { ProposalSubmitter, SubmitProposalRequest, SubmittedProposal } from '../gateway/proposalSubmitter'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { CaseId } from '../../contract/ids/entityIds'
import type { CaseRecord } from '../cases/caseRecord'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'

/** Reason recorded when an agent case is escalated because no model is configured. */
export const AGENT_NOT_CONFIGURED_REASON = 'agent not configured'

/** Reads the case with its evidence. */
export interface CaseLookup {
  findCase(caseId: CaseId): Promise<CaseRecord | undefined>
}

/** The agent: investigates evidence and returns a proposal for the gateway. It never throws. */
export interface CaseProposer {
  propose(evidence: EvidenceBundle): Promise<SubmitProposalRequest>
}

/** Escalates a claimed case without a proposal, with its audit entry. `false` means the lease was lost. */
export interface CaseEscalation {
  escalate(claimed: ClaimedCase, reason: string): Promise<boolean>
}

/** What the routing service is built from. Without a `proposer`, cases for the agent are escalated. */
export interface CaseRoutingDependencies {
  readonly cases: CaseLookup
  readonly submitter: ProposalSubmitter
  readonly escalation: CaseEscalation
  readonly logger: Logger
  readonly proposer?: CaseProposer
}

/**
 * Routes one claimed case: compliance cases are escalated and never reach rules or the agent, rules come first,
 * the agent takes what the rules leave, and every proposal goes through the gateway with the lease holder named.
 * It throws only for infrastructure errors, which the case processor logs.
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
    const { proposer } = this._deps

    if (proposer === undefined) {
      this._deps.logger.warn({ caseId: claimed.caseId }, 'No agent is configured: escalating the case')
      return this._escalate(claimed, AGENT_NOT_CONFIGURED_REASON)
    }

    const request = await proposer.propose(evidence)

    return this._submit({ ...request, lockedBy: claimed.lockedBy })
  }

  /** A lost lease surfaces from the gateway as a `ConflictError`; the other errors are infrastructure and propagate. */
  private async _submit(request: SubmitProposalRequest): Promise<CaseRouteOutcome> {
    try {
      return toRouteOutcome(await this._deps.submitter.submit(request))
    } catch (err) {
      if (err instanceof ConflictError) return { type: CaseRouteOutcomeType.CaseLeaseLost }
      throw err
    }
  }

  private async _escalate(claimed: ClaimedCase, reason: string): Promise<CaseRouteOutcome> {
    const applied = await this._deps.escalation.escalate(claimed, reason)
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
