import { ConflictError, NotFoundError } from '../errors'
import { CaseStatus } from '../../contract/cases/caseStatus'
import { ProposalStatus } from '../../contract/gateway/proposalStatus'
import { planFixPosting } from './fixPosting'
import { withRealValues, RealValuesType } from './proposalDetokenization'
import { ProposalOutcomeType } from './proposalOutcomes'

import type { FixPreview, ProposalInvalidated } from './proposalOutcomes'
import type { CaseRepository } from '../cases/caseRepository'
import type { ProposalId } from '../../contract/ids/entityIds'
import type { RailAccountDirectory } from './railAccounts'
import type { ProposalRepository } from './proposalRepository'

/**
 * The dry run of an open proposal for a read: no lock, no transaction, no write. A proposal whose tokens no
 * longer resolve is reported as invalidated and left as it is; only approve, reject and preview act on it.
 * @param deps - the stores and the rail accounts (loaded by the caller)
 * @param proposalId - the proposal
 * @throws NotFoundError when the proposal does not exist
 * @throws ConflictError when the proposal is no longer open or its case is not `needs_review`
 */
export async function peekProposal(
  deps: {
    readonly proposals: ProposalRepository
    readonly cases: CaseRepository
    readonly railAccounts: RailAccountDirectory
  },
  proposalId: ProposalId,
): Promise<FixPreview | ProposalInvalidated> {
  const stored = await deps.proposals.find(proposalId)

  if (stored === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)

  const record = await deps.cases.findCase(stored.caseId)

  if (record === undefined) throw new NotFoundError(`Proposal not found: ${proposalId}`)
  if (stored.status !== ProposalStatus.Open) throw new ConflictError(`The proposal is ${stored.status}`)
  if (record.status !== CaseStatus.NeedsReview) throw new ConflictError(`The case is ${record.status}`)

  const real = withRealValues(stored.proposal, stored.author.source, record.evidence)

  if (real.type === RealValuesType.DetokenizeFailure)
    return { type: ProposalOutcomeType.ProposalInvalidated, reason: real.reason }

  const { evidence } = record
  const posting = planFixPosting(real.proposal.action, evidence, deps.railAccounts.forRail(evidence.payment.rail))

  return { type: ProposalOutcomeType.FixPreview, entries: posting?.entries ?? [] }
}
