import type { CaseId, ProposalId } from '../../contract/ids/entityIds'
import type { Proposal } from '../../contract/gateway/proposal'
import type { ProposalAuthor } from './proposalAuthors'

/** A proposal to put in front of the gateway. Parameters of an agent proposal hold tokens, not real values. */
export interface SubmitProposalRequest {
  readonly caseId: CaseId
  readonly proposal: Proposal
  readonly author: ProposalAuthor
  /**
   * The case processor that holds the lease. Required for rules and agent authors: the case must be `processing`
   * with this holder and an unexpired lease, otherwise the call throws `ConflictError` and writes nothing.
   * Reviewers do not need it.
   */
  readonly lockedBy?: string
}

/** What the gateway did with a proposal. */
export type SubmittedProposal = ProposalStored | ProposalBlocked | CaseEscalatedByProposal

/** Tags of `SubmittedProposal`. */
export const SubmittedProposalType = {
  ProposalStored: 'proposalStored',
  ProposalBlocked: 'proposalBlocked',
  CaseEscalatedByProposal: 'caseEscalatedByProposal',
} as const

/** The proposal passed detokenizing, policy and the dry run, and is open for review. */
export interface ProposalStored {
  readonly type: typeof SubmittedProposalType.ProposalStored
  readonly proposalId: ProposalId
}

/** The proposal broke a policy or could not be detokenized. Nothing is stored for review, the block is audited. */
export interface ProposalBlocked {
  readonly type: typeof SubmittedProposalType.ProposalBlocked
  readonly reason: string
}

/** The proposal was `escalate`, so the case moved to `escalated` and no approval is needed. */
export interface CaseEscalatedByProposal {
  readonly type: typeof SubmittedProposalType.CaseEscalatedByProposal
  readonly reason: string
}

/**
 * The only door through which a proposal enters the system. The gateway implements it (T3.1). The router (T3.3)
 * and the agent callers use it. Implementations detokenize, check policy, dry-run the ledger entries and write the
 * audit log, in one database transaction with the status change.
 */
export interface ProposalSubmitter {
  /** Stores an acceptable proposal for review, or reports why it was blocked or escalated. */
  submit(request: SubmitProposalRequest): Promise<SubmittedProposal>
}
