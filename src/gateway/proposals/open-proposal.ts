import { ConflictError } from '../../../contract/errors/app.errors'
import { ProposalStatus } from '../../../contract/gateway/proposal.types'
import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { withRealValues, RealValuesType } from '../proposal-detokenization/proposal-detokenization'
import { ProposalChangedError } from './open-proposal.errors'

import type { CaseRecord } from '../../cases'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { DetokenizeFailure } from '../proposal-detokenization/proposal-detokenization'
import type { StoredProposal } from './proposal.repository'

/** Tag of `OpenProposal`, which `openProposal` returns beside a `DetokenizeFailure`. */
export const OpenProposalType = {
  OpenProposal: 'openProposal',
} as const

/** An open proposal, its case, and the proposal with real values. */
export interface OpenProposal {
  readonly type: typeof OpenProposalType.OpenProposal
  readonly stored: StoredProposal
  readonly record: CaseRecord
  readonly real: Proposal
}

/**
 * Checks that a stored proposal can still be decided on, and gives it real values.
 * @param stored - the proposal as stored
 * @param record - its case
 * @returns the open proposal, or why its tokens no longer resolve
 * @throws ProposalChangedError when the proposal is no longer open
 * @throws ConflictError when its case is not `needs_review`
 */
export function openProposal(stored: StoredProposal, record: CaseRecord): OpenProposal | DetokenizeFailure {
  if (stored.status !== ProposalStatus.Open) throw new ProposalChangedError(stored.status)
  if (record.status !== CaseStatus.NeedsReview) throw new ConflictError(`The case is ${record.status}`)

  const real = withRealValues(stored.proposal, stored.author.source, record.evidence)

  if (real.type === RealValuesType.DetokenizeFailure) return real

  return { type: OpenProposalType.OpenProposal, stored, record, real: real.proposal }
}
