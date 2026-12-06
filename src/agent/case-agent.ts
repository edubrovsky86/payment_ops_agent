import { buildTokenMap } from '../pseudonym'
import { tokenizeEvidence } from '../pseudonym'
import { escalateProposal, FallbackCause } from './llm/proposal-parser/proposal-parser'
import { findTokenViolation, violationProposal } from './proposal-token-check'
import { buildEvidenceMessage, PROMPT_VERSION, SYSTEM_PROMPT } from './agent-prompts'
import { AgentToolbox } from './tools/agent-toolbox'
import { createCaseTools } from './tools/case-tools/case-tools'
import { ProposalAuthorType } from '../gateway'

import type { AgentLoop } from './agent-loop/agent-loop'
import type { Logger } from '../logger'
import type { SubmitProposalRequest } from '../gateway'
import type { EvidenceBundle } from '../../contract/cases/evidence-bundle.types'
import type { ChainReader } from './tools/chain-reader'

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
