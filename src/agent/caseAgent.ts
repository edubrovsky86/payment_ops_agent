import { buildTokenMap } from '../pseudonym/tokenMap'
import { tokenizeEvidence } from '../pseudonym/tokenizeEvidence'
import { escalateProposal, FallbackCause } from './llm/proposalParser'
import { findTokenViolation, violationProposal } from './proposalTokenCheck'
import { buildEvidenceMessage, PROMPT_VERSION, SYSTEM_PROMPT } from './agentPrompts'
import { AgentToolbox } from './tools/agentToolbox'
import { createCaseTools } from './tools/caseTools'
import { ProposalAuthorType } from '../gateway/proposalAuthors'

import type { AgentLoop } from './agentLoop'
import type { Logger } from '../logger/logger'
import type { SubmitProposalRequest } from '../gateway/proposals/gatewayService'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { ChainReader } from './tools/chainReader'

/**
 * Investigates a case the rules could not resolve and returns a proposal for the gateway. The model sees only the
 * tokenized evidence, its tools are read-only, and the proposal holds tokens: the gateway turns them back into real
 * values, checks policy and decides. Every failure returns an `escalate` proposal.
 */
export class CaseAgent {
  constructor(
    private readonly _loop: AgentLoop,
    private readonly _chain: ChainReader,
    private readonly _logger: Logger,
  ) {}

  /**
   * Proposes a fix for a case. Never throws.
   * @param evidence - the case evidence with real values
   * @returns the request to hand to `Gateway.submit`: a tokenized proposal and its agent author
   */
  public async propose(evidence: EvidenceBundle): Promise<SubmitProposalRequest> {
    try {
      return await this._investigate(evidence)
    } catch (error) {
      this._logger.error({ err: error, caseId: evidence.caseId }, 'The case agent failed, escalating')
      return this._request(evidence, escalateProposal(FallbackCause.CallFailed), this._loop.model)
    }
  }

  private async _investigate(evidence: EvidenceBundle): Promise<SubmitProposalRequest> {
    const tokens = buildTokenMap(evidence)
    const tokenized = tokenizeEvidence(evidence, tokens)
    const toolbox = new AgentToolbox(createCaseTools({ real: evidence, tokenized, tokens }, this._chain))

    const result = await this._loop.run({
      caseId: evidence.caseId,
      promptVersion: PROMPT_VERSION,
      system: SYSTEM_PROMPT,
      firstMessage: buildEvidenceMessage(tokenized),
      toolbox,
    })

    if (result.cause !== undefined) {
      this._logger.warn({ err: result.cause, caseId: evidence.caseId, outcome: result.outcome }, 'The agent fell back')
    }

    const violation = findTokenViolation(result.proposal, tokens, tokenized)

    if (violation !== undefined) {
      this._logger.warn({ caseId: evidence.caseId, violation }, 'The agent proposal broke the token rules, escalating')
      return this._request(evidence, violationProposal(violation), result.model)
    }

    return this._request(evidence, result.proposal, result.model)
  }

  private _request(
    evidence: EvidenceBundle,
    proposal: SubmitProposalRequest['proposal'],
    model: string,
  ): SubmitProposalRequest {
    return {
      caseId: evidence.caseId,
      proposal,
      author: { type: ProposalAuthorType.AgentAuthor, model, promptVersion: PROMPT_VERSION },
    }
  }
}
