import type { CaseId, ProposalId } from '../types/entityIds'
import type { Role } from '../types/role'
import type { Proposal } from '../types/proposal'

/** Where a proposal came from. The gateway stores it with the proposal. */
export type ProposalAuthor = RulesAuthor | AgentAuthor | HumanAuthor

/** A deterministic rule proposed the fix. */
export interface RulesAuthor {
  readonly type: 'rulesAuthor'
}

/** The agent proposed the fix. */
export interface AgentAuthor {
  readonly type: 'agentAuthor'
  readonly model: string
  readonly promptVersion: string
}

/** A reviewer edited a proposal or fixed an escalated case. */
export interface HumanAuthor {
  readonly type: 'humanAuthor'
  readonly displayName: string
  /** The reviewer's role: policy lets only `compliance` users propose on a compliance case. */
  readonly role: Role
}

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

/** The proposal passed detokenizing, policy and the dry run, and is open for review. */
export interface ProposalStored {
  readonly type: 'proposalStored'
  readonly proposalId: ProposalId
}

/** The proposal broke a policy or could not be detokenized. Nothing is stored for review, the block is audited. */
export interface ProposalBlocked {
  readonly type: 'proposalBlocked'
  readonly reason: string
}

/** The proposal was `escalate`, so the case moved to `escalated` and no approval is needed. */
export interface CaseEscalatedByProposal {
  readonly type: 'caseEscalatedByProposal'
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
