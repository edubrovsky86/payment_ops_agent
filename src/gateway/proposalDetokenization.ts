import { buildTokenMap, detokenizeProposal, UnknownTokenError } from '../pseudonym'
import { TokenNotAllowedError } from '../pseudonym/pseudonymErrors'
import { ProposalSource } from '../types/proposalSource'

import type { EvidenceBundle } from '../types/evidenceBundle'
import type { Proposal } from '../types/proposal'

/** The result of `withRealValues`. */
export type RealValues = ProposalWithRealValues | DetokenizeFailure

/** The proposal with its real values. */
export interface ProposalWithRealValues {
  readonly type: 'proposalWithRealValues'
  readonly proposal: Proposal
}

/** The proposal holds a token the case does not know, or one in a place that takes none. */
export interface DetokenizeFailure {
  readonly type: 'detokenizeFailure'
  readonly reason: string
}

/**
 * Gives an agent proposal its real values, so policy and the dry run see what the payment will use. Proposals
 * of rules and reviewers already hold real values and pass through unchanged.
 * @param proposal - the proposal as stored or submitted
 * @param source - who made it
 * @param evidence - the case evidence, which the token map is rebuilt from
 * @returns the proposal with real values, or the reason it cannot be trusted
 */
export function withRealValues(proposal: Proposal, source: ProposalSource, evidence: EvidenceBundle): RealValues {
  if (source !== ProposalSource.Agent) return { type: 'proposalWithRealValues', proposal }
  try {
    return { type: 'proposalWithRealValues', proposal: detokenizeProposal(proposal, buildTokenMap(evidence)) }
  } catch (err) {
    if (err instanceof UnknownTokenError || err instanceof TokenNotAllowedError) {
      return { type: 'detokenizeFailure', reason: err.message }
    }
    throw err
  }
}
