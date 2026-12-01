import type { ApprovalDecision, Proposal, ProposalSource, ProposalStatus } from '../../contract/gateway/proposal'
import type { AuditDecision, FixAction } from '../../contract/cases/caseEnums'
import type { CaseId, ProposalId } from '../../contract/ids/entityIds'

/** A reviewer's decision on a proposal. */
export interface ApprovalSnapshot {
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note: string | null
  readonly at: Date
}

/** A stored proposal with its decisions. Parameters of an agent proposal hold tokens. */
export interface ProposalSnapshot {
  readonly id: ProposalId
  readonly caseId: CaseId
  readonly source: ProposalSource
  readonly status: ProposalStatus
  /** A rule name, `agent` or the reviewer's display name. */
  readonly author: string
  readonly model: string | null
  readonly promptVersion: string | null
  readonly createdAt: Date
  readonly proposal: Proposal
  readonly approvals: readonly ApprovalSnapshot[]
}

/** One audit log row. */
export interface AuditSnapshot {
  readonly id: string
  readonly at: Date
  readonly caseId: CaseId | null
  readonly actor: string
  readonly event: string
  readonly action: FixAction | null
  readonly decision: AuditDecision
  readonly reason: string
  readonly reference: string | null
}
