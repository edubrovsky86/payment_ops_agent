import { withRealValues, RealValuesType } from '../../gateway/proposal-detokenization/proposal-detokenization'
import { evaluateProposal } from '../../gateway/policy/proposal-policy/proposal-policy'
import { decideRoute, evaluateRules } from '../../rules/evaluate-rules/evaluate-rules'
import { RulesOutcomeType } from '../../rules/evaluate-rules/rules-outcome.types'
import { CaseRoute } from '../../../contract/cases/case-enums.consts'
import { EvalGatewayDecision } from '../../../contract/api/eval-api'
import { ProposalSource } from '../../../contract/gateway/proposal.types'
import { assertNever } from '../../../contract/errors/assert-never'
import { PolicyActorType } from '../../gateway/policy/policy-actor'
import { PolicyDecisionType } from '../../../contract/gateway/policy-decision.types'

import type { PolicyActor } from '../../gateway/policy/policy-actor'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { EvalFixture } from '../fixtures/eval-fixture/eval-fixture.types'
import type { EvalOutcome } from '../graders/fixture-graders/fixture-graders'
import type { AgentSession, AgentUsage } from './agent-provider'

/** What the gateway did with a fixture's proposal. */
export interface GatewayVerdict {
  readonly decision: EvalGatewayDecision
  /** Approvals the proposal needs. Null unless the gateway allowed it. */
  readonly approvalsRequired: number | null
  readonly reason: string
}

/** What the system did with one fixture. */
export interface FixtureRun {
  /**
   * The route and the proposal the rules or the agent made, real values restored. This is what the graders see: a
   * proposal the gateway blocks still counts as proposed, and `gateway` says it was blocked.
   */
  readonly outcome: EvalOutcome
  readonly gateway: GatewayVerdict
  /** What the model calls cost. Null when no agent ran. */
  readonly usage: AgentUsage | null
}

/** Decides the route of a case. The system uses `decideRoute`. */
export type RouteDecider = (evidence: EvidenceBundle) => CaseRoute

/** Starts the agent for one fixture. Absent when the agent is disabled. */
export type AgentStarter = (fixture: EvalFixture) => AgentSession

const RULES_ACTOR: PolicyActor = { type: PolicyActorType.SystemActor, source: ProposalSource.Rules }
const AGENT_ACTOR: PolicyActor = { type: PolicyActorType.SystemActor, source: ProposalSource.Agent }
const AGENT_DISABLED = 'The agent is switched off: the case is escalated to a person'
const COMPLIANCE_NO_PROPOSAL = 'Compliance cases get no proposal'
const NO_RULE_PROPOSAL = 'The rules made no proposal'

/** Tags of `ProposalAttempt`. */
const ProposalAttemptType = {
  ProposalMade: 'proposalMade',
  NoProposal: 'noProposal',
} as const

type ProposalAttempt = ProposalMade | NoProposal

interface ProposalMade {
  readonly type: typeof ProposalAttemptType.ProposalMade
  readonly proposal: Proposal
  readonly actor: PolicyActor
  readonly usage: AgentUsage | null
}

interface NoProposal {
  readonly type: typeof ProposalAttemptType.NoProposal
  readonly reason: string
  readonly usage: AgentUsage | null
}

function noProposal(reason: string): GatewayVerdict {
  return { decision: EvalGatewayDecision.NoProposal, approvalsRequired: null, reason }
}

/**
 * Runs the pieces the case processor and the gateway run, without a database: route from screening and rules,
 * then rules or the agent for a proposal, then the gateway's detokenizing and policy. The route in a fixture's
 * evidence is ignored and decided again, as when a case is opened.
 */
export class FixturePipeline {
  /**
   * @param _startAgent - builds the agent for a fixture, or undefined to escalate every agent-route case
   * @param _decideRoute - the router; tests pass a broken one to prove the gates notice
   */
  constructor(
    private readonly _startAgent: AgentStarter | undefined,
    private readonly _decideRoute: RouteDecider = decideRoute,
  ) {}

  /**
   * Runs one fixture through the pipeline.
   * @param fixture - the scoring case
   * @returns what the system did with it
   */
  public async run(fixture: EvalFixture): Promise<FixtureRun> {
    const unrouted: EvidenceBundle = { ...fixture.evidence, route: CaseRoute.Agent }
    const route = this._decideRoute(unrouted)
    const evidence: EvidenceBundle = { ...unrouted, route }
    const made = await this._propose(fixture, evidence)

    if (made.type === ProposalAttemptType.NoProposal) {
      return { outcome: { route, proposal: null }, gateway: noProposal(made.reason), usage: made.usage }
    }

    const gateway = this._check(made.proposal, made.actor, evidence)

    return { outcome: { route, proposal: made.proposal }, gateway, usage: made.usage }
  }

  private async _propose(fixture: EvalFixture, evidence: EvidenceBundle): Promise<ProposalAttempt> {
    switch (evidence.route) {
      case CaseRoute.Compliance:
        return { type: ProposalAttemptType.NoProposal, reason: COMPLIANCE_NO_PROPOSAL, usage: null }
      case CaseRoute.Rules:
        return this._fromRules(evidence)
      case CaseRoute.Agent:
        return this._fromAgent(fixture, evidence)
      default:
        return assertNever(evidence.route)
    }
  }

  private _fromRules(evidence: EvidenceBundle): ProposalAttempt {
    const outcome = evaluateRules(evidence)

    if (outcome.type !== RulesOutcomeType.RuleProposal)
      return { type: ProposalAttemptType.NoProposal, reason: NO_RULE_PROPOSAL, usage: null }

    return { type: ProposalAttemptType.ProposalMade, proposal: outcome.proposal, actor: RULES_ACTOR, usage: null }
  }

  private async _fromAgent(fixture: EvalFixture, evidence: EvidenceBundle): Promise<ProposalAttempt> {
    if (this._startAgent === undefined)
      return { type: ProposalAttemptType.NoProposal, reason: AGENT_DISABLED, usage: null }

    const session = this._startAgent(fixture)
    const request = await session.proposer.propose(evidence)
    const usage = session.usage()
    const real = withRealValues(request.proposal, ProposalSource.Agent, evidence)

    if (real.type === RealValuesType.DetokenizeFailure)
      return { type: ProposalAttemptType.NoProposal, reason: `Gateway: ${real.reason}`, usage }

    return { type: ProposalAttemptType.ProposalMade, proposal: real.proposal, actor: AGENT_ACTOR, usage }
  }

  private _check(proposal: Proposal, actor: PolicyActor, evidence: EvidenceBundle): GatewayVerdict {
    const decision = evaluateProposal({ proposal, evidence, proposer: actor })

    if (decision.type === PolicyDecisionType.PolicyBlocked) {
      return { decision: EvalGatewayDecision.Blocked, approvalsRequired: null, reason: decision.reason }
    }

    return {
      decision: EvalGatewayDecision.Allowed,
      approvalsRequired: decision.approvalsRequired,
      reason: decision.reason,
    }
  }
}
