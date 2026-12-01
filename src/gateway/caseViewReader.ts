import type { ApprovalDecision, Proposal, ProposalSource, ProposalStatus } from '../../contract/gateway/proposal'
import type { AuditDecision, CaseRoute, FixAction } from '../../contract/cases/caseEnums'
import type { CaseId, ProposalId } from '../../contract/ids/entityIds'

/** Read-only queries the case views need. `CaseViewRepository` implements it on Postgres. */
export interface CaseViewReader {
  /** The newest proposal of the case with its decisions, whatever its status. */
  findLatestProposal(caseId: CaseId): Promise<ProposalSnapshot | undefined>

  /** The audit entries of a case, oldest first. */
  listCaseAudit(caseId: CaseId): Promise<readonly AuditSnapshot[]>

  /** The newest audit entries that match the filter. */
  listAudit(filter: AuditFilter): Promise<readonly AuditSnapshot[]>
}

/** Which audit rows a list returns. */
export interface AuditFilter {
  readonly decision?: AuditDecision
  readonly action?: FixAction
  /** Leaves out the rows of cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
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

/** A reviewer's decision on a proposal. */
export interface ApprovalSnapshot {
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note: string | null
  readonly at: Date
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
